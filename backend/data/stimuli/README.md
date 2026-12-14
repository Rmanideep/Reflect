# Stimuli Folders

Drop your collected psychology test content into these three folders:

1. `tat/` — **TAT images** (`.jpg`, `.jpeg`, `.png`, `.webp`)
   - Annotated as: `normal`, `moderate`, `negative`, `hazy`
   - When you run the script, images are renamed serially (`tat_001.jpeg`, `tat_002.jpeg`, ...) and moved into `backend/data/annotated/tat/`
   - Served by FastAPI at `/media/tat/<filename>`

2. `wat/` — **WAT word lists** (`.txt` or `.csv`, one word per line)
   - Annotated as: `positive`, `neutral`, `negative`

3. `srt/` — **SRT situations** (`.txt` or `.csv`, one situation per line)

## Run the Annotation & Sync Script

```bash
cd /Users/manideep/Documents/01_coding/Projects/reflect01/backend

# Interactive mode (prompts you to tag new TAT images & WAT words, and imports SRT):
.venv/bin/python -m scripts.annotate_stimuli

# Auto-tag WAT words using your local Ollama model:
.venv/bin/python -m scripts.annotate_stimuli --use-ai

# Also open each TAT image in macOS Preview while tagging:
.venv/bin/python -m scripts.annotate_stimuli --preview
```
