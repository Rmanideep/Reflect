from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import logging
from time import perf_counter
import uuid

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.ai.json_util import parse_json_object
from app.ai.output_schemas import SYNTHESIS_OUTPUT_SCHEMA
from app.ai.providers.base import LLMProvider
from app.ai.tracing import record_ai_trace
from app.ai.providers.registry import (
    get_escalation_provider,
    get_practice_provider,
    get_stage_provider,
)
from app.database.models.evaluation_engine import (
    Evaluation,
    EvaluatorCheckpoint,
    EvidenceItem,
    Report,
)

logger = logging.getLogger(__name__)


def _session_responses_hash(responses: list[ResponseInput]) -> str:
    payload = sorted(
        [(str(r.response_id), (r.response_text or "").strip()) for r in responses],
        key=lambda pair: pair[0],
    )
    return hashlib.sha256(json.dumps(payload, ensure_ascii=False).encode("utf-8")).hexdigest()


def _load_checkpoint(
    db: Session,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    responses_hash: str,
    use_ai: bool,
) -> EvaluatorOutput | None:
    try:
        row = db.scalar(
            select(EvaluatorCheckpoint).where(
                EvaluatorCheckpoint.user_id == user_id,
                EvaluatorCheckpoint.session_id == session_id,
                EvaluatorCheckpoint.responses_hash == responses_hash,
                EvaluatorCheckpoint.use_ai == use_ai,
            )
        )
        if row is None or not row.output_json:
            return None
        return EvaluatorOutput.model_validate(row.output_json)
    except Exception:
        logger.exception("Failed loading evaluator checkpoint for session %s", session_id)
        return None


def _save_checkpoint(
    db: Session,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    test_type: str,
    responses_hash: str,
    use_ai: bool,
    output: EvaluatorOutput,
) -> None:
    try:
        existing = db.scalar(
            select(EvaluatorCheckpoint).where(
                EvaluatorCheckpoint.user_id == user_id,
                EvaluatorCheckpoint.session_id == session_id,
                EvaluatorCheckpoint.responses_hash == responses_hash,
                EvaluatorCheckpoint.use_ai == use_ai,
            )
        )
        serialized = output.model_dump(mode="json")
        if existing is None:
            db.add(
                EvaluatorCheckpoint(
                    user_id=user_id,
                    session_id=session_id,
                    test_type=test_type,
                    responses_hash=responses_hash,
                    use_ai=use_ai,
                    output_json=serialized,
                )
            )
        else:
            existing.output_json = serialized
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Could not persist evaluator checkpoint for session %s", session_id)


def _clear_checkpoints(db: Session, user_id: uuid.UUID, session_ids: list[uuid.UUID]) -> None:
    if not session_ids:
        return
    try:
        db.execute(
            delete(EvaluatorCheckpoint).where(
                EvaluatorCheckpoint.user_id == user_id,
                EvaluatorCheckpoint.session_id.in_(session_ids),
            )
        )
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Could not prune evaluator checkpoints for user %s", user_id)
from app.database.models.identity import CandidateProfile, PIQProfile
from app.evaluation_engine.critical_review import CriticalReviewAgent
from app.evaluation_engine.cross_test import CrossTestAnalysisEngine, normalize_olq
from app.evaluation_engine.evaluators.base import BaseTestEvaluator
from app.evaluation_engine.evaluators.sdt import SDTEvaluator
from app.evaluation_engine.evaluators.srt import SRTEvaluator
from app.evaluation_engine.evaluators.tat import TATEvaluator
from app.evaluation_engine.evaluators.wat import WATEvaluator
from app.evaluation_engine.reports import CandidateReport, ReportGenerationEngine, resolve_candidate_name
from app.ai.usage_cost import estimate_cost_usd, rates_for_model, usd_to_micros
from app.evaluation_engine.schemas import (
    CommonEvidenceItem,
    EvaluatorOutput,
    MultiAgentEvaluationRequest,
    ResponseInput,
    RunMetadata,
    TestTypeCode,
    EvaluatorUsageBreakdown,
)


class EvaluationOrchestrator:
    """Central orchestrator coordinating the 7-component Multi-Agent Evaluation Engine."""

    def __init__(
        self,
        provider: LLMProvider | None = None,
        cross_test_engine: CrossTestAnalysisEngine | None = None,
        critical_review_agent: CriticalReviewAgent | None = None,
        report_engine: ReportGenerationEngine | None = None,
    ) -> None:
        self._provider = provider
        self.cross_test_engine = cross_test_engine or CrossTestAnalysisEngine()
        self.critical_review_agent = critical_review_agent or CriticalReviewAgent()
        self.report_engine = report_engine or ReportGenerationEngine()
        self.last_run_metadata: RunMetadata | None = None

    def _stage_provider(self, stage: str) -> LLMProvider:
        return self._provider or get_stage_provider(stage)

    def _escalation(self) -> LLMProvider | None:
        return None if self._provider is not None else get_escalation_provider()

    def _build_evaluators(
        self, use_ai: bool, practice: bool = False
    ) -> dict[TestTypeCode, BaseTestEvaluator]:
        classes: dict[TestTypeCode, type[BaseTestEvaluator]] = {
            TestTypeCode.TAT: TATEvaluator,
            TestTypeCode.WAT: WATEvaluator,
            TestTypeCode.SRT: SRTEvaluator,
            TestTypeCode.SDT: SDTEvaluator,
        }
        if not use_ai:
            return {code: cls() for code, cls in classes.items()}
        escalation = self._escalation()
        practice_provider = (
            get_practice_provider() if practice and self._provider is None else None
        )
        return {
            code: cls(
                provider=practice_provider or self._stage_provider(code.value.lower()),
                escalation_provider=escalation,
            )
            for code, cls in classes.items()
        }

    def run(
        self,
        request: MultiAgentEvaluationRequest,
        db: Session | None = None,
    ) -> CandidateReport:
        """Execute the full evaluation pipeline:
        1. Validate input & collect completed test sessions.
        2. Run relevant test-specific evaluators (TAT, WAT, SRT, SDT).
        3. Collect & validate CommonEvidenceItems.
        4. Run Cross-Test Analysis Engine.
        5. Run Critical Review Agent.
        6. Run Report Generation Engine.
        7. Optionally persist to PostgreSQL/SQLAlchemy.
        """
        started = perf_counter()
        evaluators = self._build_evaluators(use_ai=request.use_ai)

        evaluator_outputs: list[EvaluatorOutput] = []
        responses_by_id: dict[uuid.UUID, ResponseInput] = {}
        prompt_versions: dict[str, str] = {}
        per_test_usage: list[EvaluatorUsageBreakdown] = []
        total_in_tokens = 0
        total_out_tokens = 0
        total_retries = 0
        llm_call_count = 0
        synthesis_in = 0
        synthesis_out = 0
        synthesis_model: str | None = None
        synthesis_cost_usd = 0.0
        provider_name = "deterministic"
        model_name: str | None = "rule_v1"

        # Load checkpoints on main thread (SQLAlchemy Session is not thread-safe), then
        # run uncached AI evaluators concurrently to cut battery latency ~3-4x.
        session_plans: list[tuple[int, object, str, EvaluatorOutput | None]] = []
        for idx, session in enumerate(request.sessions):
            for resp in session.responses:
                responses_by_id[resp.response_id] = resp
            resp_hash = _session_responses_hash(session.responses)
            cached: EvaluatorOutput | None = None
            if db is not None and request.use_ai:
                cached = _load_checkpoint(
                    db, request.user_id, session.session_id, resp_hash, request.use_ai
                )
                if cached is not None:
                    logger.info(
                        "Resumed %s session %s from checkpoint (no re-billing).",
                        session.test_type.value,
                        session.session_id,
                    )
            session_plans.append((idx, session, resp_hash, cached))

        pending_plans = [p for p in session_plans if p[3] is None]
        computed_by_idx: dict[int, EvaluatorOutput] = {}
        if len(pending_plans) > 1 and request.use_ai:
            def _eval_plan(plan: tuple[int, object, str, EvaluatorOutput | None]):
                p_idx, sess, _rhash, _c = plan
                ev = evaluators[sess.test_type]  # type: ignore[attr-defined]
                return p_idx, ev.evaluate(
                    session_id=sess.session_id,  # type: ignore[attr-defined]
                    responses=sess.responses,  # type: ignore[attr-defined]
                    use_ai=request.use_ai,
                )

            with ThreadPoolExecutor(max_workers=min(4, len(pending_plans))) as pool:
                for p_idx, out in pool.map(_eval_plan, pending_plans):
                    computed_by_idx[p_idx] = out
        else:
            for p_idx, sess, _rhash, _c in pending_plans:
                ev = evaluators[sess.test_type]  # type: ignore[attr-defined]
                computed_by_idx[p_idx] = ev.evaluate(
                    session_id=sess.session_id,  # type: ignore[attr-defined]
                    responses=sess.responses,  # type: ignore[attr-defined]
                    use_ai=request.use_ai,
                )

        for idx, session, resp_hash, cached in session_plans:
            reused_checkpoint = cached is not None
            output = cached if cached is not None else computed_by_idx[idx]
            if (
                not reused_checkpoint
                and db is not None
                and request.use_ai
                and output.model_provider not in {"deterministic", "rule_v1"}
            ):
                _save_checkpoint(
                    db,
                    request.user_id,
                    session.session_id,
                    session.test_type.value,
                    resp_hash,
                    request.use_ai,
                    output,
                )

            evaluator_outputs.append(output)
            if request.use_ai:
                record_ai_trace(
                    db,
                    stage=session.test_type.value.lower(),
                    status="checkpoint" if reused_checkpoint else "ok",
                    user_id=request.user_id,
                    provider=output.model_provider,
                    model=output.model_identifier,
                    prompt_version=output.prompt_version,
                    input_tokens=output.input_tokens,
                    output_tokens=output.output_tokens,
                    latency_ms=output.processing_duration_ms,
                    retry_count=output.retry_count,
                    detail={
                        "evidence_count": len(output.evidence_items),
                        "insufficient_count": sum(
                            1 for item in output.evidence_items if item.is_insufficient_evidence
                        ),
                        "checkpoint": reused_checkpoint,
                    },
                )
            prompt_versions[session.test_type.value] = output.prompt_version
            provider_name = output.model_provider
            model_name = output.model_identifier
            in_tok = output.input_tokens or 0
            out_tok = output.output_tokens or 0
            total_in_tokens += in_tok
            total_out_tokens += out_tok
            total_retries += output.retry_count
            if request.use_ai and output.model_provider not in {"deterministic", "rule_v1"}:
                if not reused_checkpoint:
                    llm_call_count += 1
                test_cost = (
                    0.0
                    if reused_checkpoint
                    else (
                        output.estimated_cost_usd
                        if output.estimated_cost_usd is not None
                        else estimate_cost_usd(
                            model=output.model_identifier,
                            input_tokens=in_tok,
                            output_tokens=out_tok,
                        )
                    )
                )
                per_test_usage.append(
                    EvaluatorUsageBreakdown(
                        test_type=session.test_type.value,
                        session_id=session.session_id,
                        model_provider=output.model_provider,
                        model_identifier=output.model_identifier,
                        input_tokens=in_tok,
                        output_tokens=out_tok,
                        retry_count=output.retry_count,
                        estimated_cost_usd=test_cost,
                    )
                )

        all_evidence: list[CommonEvidenceItem] = [
            item for out in evaluator_outputs for item in out.evidence_items
        ]

        cross_test_result = self.cross_test_engine.analyze(
            evaluator_outputs=evaluator_outputs,
            responses_by_id=responses_by_id,
            piq_context=request.piq_context,
        )

        personality_narrative: str | None = None
        if request.use_ai:
            profile_name = (request.candidate_name or "").strip() or None
            piq_data = None
            if db is not None:
                if not profile_name:
                    profile_name = db.scalar(
                        select(CandidateProfile.full_name).where(
                            CandidateProfile.user_id == request.user_id
                        )
                    )
                piq_row = db.scalar(select(PIQProfile).where(PIQProfile.user_id == request.user_id))
                piq_data = piq_row.structured_data if piq_row is not None else None
            cand_name = resolve_candidate_name(profile_name, piq_data) or None
            (
                personality_narrative,
                ai_contradictions,
                synthesis_in,
                synthesis_out,
                synthesis_model,
                synthesis_cost_usd,
            ) = self._synthesize_piq_and_personality(
                provider=self._stage_provider("synthesis"),
                escalation=self._escalation(),
                evaluator_outputs=evaluator_outputs,
                cross_test_result=cross_test_result,
                piq_context=request.piq_context,
                candidate_name=cand_name,
            )
            if synthesis_in or synthesis_out:
                llm_call_count += 1
                total_in_tokens += synthesis_in
                total_out_tokens += synthesis_out
            record_ai_trace(
                db,
                stage="synthesis",
                status="ok" if personality_narrative else "empty",
                user_id=request.user_id,
                model=synthesis_model,
                input_tokens=synthesis_in,
                output_tokens=synthesis_out,
                detail={"contradictions": len(ai_contradictions)},
            )
            for item in ai_contradictions:
                if item and item not in cross_test_result.divergences:
                    cross_test_result.divergences.append(item)

        critical_review = self.critical_review_agent.review(
            evidence_items=all_evidence,
            responses_by_id=responses_by_id,
            cross_test=cross_test_result,
        )
        if request.use_ai:
            record_ai_trace(
                db,
                stage="critical_review",
                status="ok" if critical_review.review_passed else "flagged",
                user_id=request.user_id,
                detail={
                    "approved": len(critical_review.approved_evidence_ids),
                    "flagged": len(critical_review.flagged_evidence),
                    "warnings": len(critical_review.overinterpretation_warnings),
                },
            )

        total_duration_ms = max(1, int((perf_counter() - started) * 1000))
        primary_for_rates = synthesis_model or model_name
        rate_table = rates_for_model(primary_for_rates)
        cost_rates = {
            "input": rate_table.input_per_million,
            "output": rate_table.output_per_million,
        }
        eval_cost = sum(item.estimated_cost_usd for item in per_test_usage)
        estimated_cost_usd = eval_cost + synthesis_cost_usd
        if request.use_ai:
            cost_note = (
                f"Estimated cloud inference ~${estimated_cost_usd:.4f} USD "
                f"({total_in_tokens} in / {total_out_tokens} out tokens, {llm_call_count} LLM calls)."
            )
        else:
            cost_note = "Deterministic baseline — no AI inference cost."
        run_metadata = RunMetadata(
            provider=provider_name,
            model=model_name,
            prompt_versions=prompt_versions,
            total_input_tokens=total_in_tokens,
            total_output_tokens=total_out_tokens,
            processing_duration_ms=total_duration_ms,
            retry_count=total_retries,
            llm_call_count=llm_call_count,
            use_ai=request.use_ai,
            per_test=per_test_usage,
            synthesis_input_tokens=synthesis_in,
            synthesis_output_tokens=synthesis_out,
            synthesis_model=synthesis_model,
            synthesis_estimated_cost_usd=synthesis_cost_usd,
            estimated_cost_usd=estimated_cost_usd,
            estimated_cost_usd_micros=usd_to_micros(estimated_cost_usd),
            cost_rates_usd_per_million=cost_rates,
            estimated_cost_note=cost_note,
        )
        self.last_run_metadata = run_metadata

        report = self.report_engine.generate(
            user_id=request.user_id,
            evidence_items=all_evidence,
            cross_test=cross_test_result,
            critical_review=critical_review,
            run_metadata=run_metadata,
            piq_context_used=request.piq_context is not None,
        )
        report.personality_narrative = personality_narrative

        if db is not None:
            self._persist(
                request,
                evaluator_outputs,
                report,
                cross_test_result,
                responses_by_id,
                db,
                personality_narrative=personality_narrative,
            )

        return report

    def _synthesize_piq_and_personality(
        self,
        provider: LLMProvider,
        evaluator_outputs: list[EvaluatorOutput],
        cross_test_result: object,
        piq_context: object | None,
        candidate_name: str | None = None,
        escalation: LLMProvider | None = None,
    ) -> tuple[str | None, list[str], int, int, str | None, float]:
        """Run an AI cross-test + PIQ consistency check to generate personality narrative and contradictions."""
        try:
            piq_block = "No PIQ provided."
            if piq_context is not None:
                piq_block = json.dumps(
                    {
                        "education_summary": getattr(piq_context, "education_summary", None),
                        "activities_and_sports": getattr(piq_context, "activities_and_sports", None),
                        "responsibilities_held": getattr(piq_context, "responsibilities_held", None),
                        "achievements": getattr(piq_context, "achievements", None),
                    },
                    indent=2,
                )

            findings_summary = [
                {
                    "test_type": out.test_type.value,
                    "summary": out.summary,
                    "attempted_count": sum(1 for i in out.evidence_items if not i.is_insufficient_evidence),
                    "total_items": len(out.evidence_items),
                    "constructive_count": sum(
                        1
                        for i in out.evidence_items
                        if i.evidence_direction.value == "constructive"
                    ),
                    "needs_reflection_count": sum(
                        1
                        for i in out.evidence_items
                        if i.evidence_direction.value == "needs_reflection"
                    ),
                    "items": [
                        {
                            "quote": i.quoted_text[:120],
                            "direction": i.evidence_direction.value,
                            "olqs": i.potential_olqs,
                            "observation": i.observation[:140],
                        }
                        for i in out.evidence_items
                    ],
                }
                for out in evaluator_outputs
            ]
            calling_name = candidate_name.split()[-1] if candidate_name else ""
            name_hint = (
                f"This overview is about {calling_name}. Use the name {calling_name} in the overview. "
                "Do not write 'you' or 'the candidate' in the overview. "
                if candidate_name
                else ""
            )
            system_prompt = (
                "You write a concise, descriptive Personality Review (overall impression) for Reflect, "
                "like an experienced SSB psychologist giving a crisp verbal overview of how the candidate projects himself. "
                "Never invent a school, sport, job, family fact, or quality that is not in the PIQ or the findings. "
                "Do NOT list granular percentages, exam ranks, dates, university names, exact word echoes, blank item names, "
                "or slide/ref numbers (those details belong in the later sections of the report). "
                "Do NOT quote long passages or copy whole sentences verbatim. "
                "Write strictly in clear, readable, high-level prose summarizing WHO the candidate is, HOW he thinks and acts "
                "under pressure, and how he projects himself overall. "
                "Never use raw field names like 'responsibilities_held', 'education_summary', or 'activities_and_sports' — use plain English (e.g. 'your PIQ responsibilities'). "
                "For 'piq_contradictions' and 'cross_test_contradictions': ONLY flag an item when written answers directly contradict, negate, or sharply ironize what he claimed (e.g. claiming calmness in SDT while writing panic, anger, or avoidance in SRT/WAT). "
                "Do NOT treat normal optimistic TAT story outcomes as contradicting a claim of learning from setbacks. "
                "If a real responsibility or role appears in SDT/TAT (such as class representative) but is missing from the PIQ, phrase it constructively as a suggestion: e.g. 'You mentioned being class representative in your teachers section, which is not listed in your PIQ responsibilities. If you held that role, add it to your PIQ so both stay aligned.' "
                "Keep the tone analytical yet suggestive, like a supportive SSB psychologist advising a candidate. "
                f"{name_hint}"
                "Return ONLY JSON: "
                '{"personality_narrative": "EXACTLY two short, easy-to-read paragraphs (about 3-4 sentences each, ~110-150 words total). '
                'Paragraph 1: Overall view of his personality and background — how he comes across, his core strengths, and the way he approaches responsibility and teamwork. '
                'Paragraph 2: Where his self-projection feels thin, cautious, or uneven overall, and the 1-2 broad habits that will make his expression sharper and more balanced.", '
                '"piq_contradictions": ["only genuine negation/irony OR a constructive note to add a forgotten responsibility to the PIQ; otherwise empty list"], '
                '"cross_test_contradictions": ["only genuine negation/irony where one test directly contradicts another; otherwise empty list"]}.'
            )
            user_prompt = (
                f"## Candidate PIQ\n{piq_block}\n\n"
                f"## Independent Test Findings\n{json.dumps(findings_summary, ensure_ascii=False)}"
            )
        except Exception:
            return None, [], 0, 0, None, 0.0

        billed_in = 0
        billed_out = 0
        billed_cost = 0.0
        last_model: str | None = None
        attempts = [provider] + ([escalation] if escalation is not None else [])
        for attempt_provider in attempts:
            try:
                raw = attempt_provider.generate_json(
                    system_prompt,
                    user_prompt,
                    json_schema=SYNTHESIS_OUTPUT_SCHEMA,
                )
            except Exception:
                continue
            billed_in += raw.input_tokens or 0
            billed_out += raw.output_tokens or 0
            billed_cost += estimate_cost_usd(
                model=raw.model_identifier,
                input_tokens=raw.input_tokens or 0,
                output_tokens=raw.output_tokens or 0,
            )
            last_model = raw.model_identifier
            try:
                parsed = parse_json_object(raw.content, "synthesis")
            except (ValueError, TypeError):
                continue
            if not isinstance(parsed, dict):
                continue
            narrative = str(parsed.get("personality_narrative") or "").strip() or None
            contradictions: list[str] = []
            for key in ("piq_contradictions", "cross_test_contradictions"):
                vals = parsed.get(key)
                if isinstance(vals, list):
                    for v in vals:
                        s = str(v).strip()
                        if s:
                            contradictions.append(s)
            return narrative, contradictions, billed_in, billed_out, raw.model_identifier, billed_cost
        return None, [], billed_in, billed_out, last_model, billed_cost

    def _persist(
        self,
        request: MultiAgentEvaluationRequest,
        evaluator_outputs: list[EvaluatorOutput],
        report: CandidateReport,
        cross_test_result: object,
        responses_by_id: dict[uuid.UUID, ResponseInput],
        db: Session,
        personality_narrative: str | None = None,
    ) -> None:
        approved_ids = set(report.critical_review.approved_evidence_ids)
        self.persisted_report_ids: list[uuid.UUID] = []
        for out in evaluator_outputs:
            evaluation = Evaluation(
                session_id=out.session_id,
                user_id=request.user_id,
                status="completed",
                model_provider=out.model_provider,
                model_identifier=out.model_identifier,
                prompt_version=out.prompt_version,
                schema_version="1.0",
                input_tokens=out.input_tokens,
                output_tokens=out.output_tokens,
                processing_time_ms=out.processing_duration_ms,
            )
            db.add(evaluation)
            db.flush()

            for item in out.evidence_items:
                if item.evidence_id not in approved_ids:
                    continue
                db.add(
                    EvidenceItem(
                        id=item.evidence_id,
                        evaluation_id=evaluation.id,
                        response_id=item.response_id,
                        quoted_text=item.quoted_text,
                        observation=item.observation,
                        interpretation=item.interpretation,
                        recommendation=item.recommendation,
                        potential_dimension=", ".join(item.potential_dimensions) or None,
                        confidence_label=item.confidence_label.value,
                        alternative_interpretation=(
                            item.alternative_interpretations[0]
                            if item.alternative_interpretations
                            else None
                        ),
                        is_insufficient_evidence=item.is_insufficient_evidence,
                    )
                )

            db_report = Report(
                evaluation_id=evaluation.id,
                user_id=request.user_id,
                summary=report.summary,
                limitations=report.limitations,
                reflection_prompts=report.reflection_prompts,
            )
            db.add(db_report)
            db.flush()
            report.report_id = db_report.id
            self.persisted_report_ids.append(db_report.id)
        db.commit()

        # Persist full color-coded booklet highlights & recurring OLQ breakdown for report rendering
        booklet_highlights = []
        for out in evaluator_outputs:
            for item in out.evidence_items:
                if item.evidence_id not in approved_ids:
                    continue
                resp = responses_by_id.get(item.response_id)
                direction = item.evidence_direction.value
                resp_text_clean = (resp.response_text if resp else item.quoted_text or "").strip()
                if direction == "constructive":
                    color = "green"
                elif direction == "neutral" or (direction == "insufficient_evidence" and resp_text_clean):
                    color = "yellow"
                else:
                    color = "red"
                norm_olqs: list[str] = []
                for o in item.potential_olqs:
                    canon = normalize_olq(o)
                    if canon and canon not in norm_olqs:
                        norm_olqs.append(canon)
                booklet_highlights.append(
                    {
                        "test_type": out.test_type.value,
                        "stimulus_text": resp.stimulus_text if resp else None,
                        "stimulus_category": resp.stimulus_category if resp else None,
                        "media_url": resp.media_url if resp else None,
                        "response_text": resp.response_text if resp else item.quoted_text,
                        "quoted_text": item.quoted_text,
                        "color": color,
                        "observation": item.observation,
                        "interpretation": item.interpretation,
                        "recommendation": item.recommendation,
                        "potential_olqs": norm_olqs,
                        "confidence_label": item.confidence_label.value,
                    }
                )

        sidecar = {
            "run_metadata": report.run_metadata.model_dump(mode="json"),
            "personality_narrative": personality_narrative,
            "booklet_highlights": booklet_highlights,
            "recurring_olqs": [
                o.model_dump(mode="json") for o in cross_test_result.recurring_olqs  # type: ignore[attr-defined]
            ],
            "contradictions": cross_test_result.divergences,  # type: ignore[attr-defined]
            "skipped_flags": [
                s.model_dump(mode="json") for s in cross_test_result.skipped_flags  # type: ignore[attr-defined]
            ],
            "duplicate_word_checks": [
                d.model_dump(mode="json")
                for d in cross_test_result.duplicate_word_checks  # type: ignore[attr-defined]
            ],
        }
        # Stored in the database (the server's disk is wiped on every deploy) and on every
        # report of the run, since history lists one row per test and any of them may be opened.
        for report_id in self.persisted_report_ids:
            stored = db.get(Report, report_id)
            if stored is not None:
                stored.details = sidecar
        db.commit()
        _clear_checkpoints(
            db,
            request.user_id,
            [s.session_id for s in request.sessions],
        )
