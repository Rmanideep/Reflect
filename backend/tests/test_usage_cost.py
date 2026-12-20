import unittest

from app.ai.usage_cost import estimate_cost_usd, rates_for_model, usd_to_micros


class UsageCostTests(unittest.TestCase):
    def test_flash_lite_rates(self) -> None:
        rates = rates_for_model("gemini-3.5-flash-lite")
        self.assertEqual(rates.input_per_million, 0.30)
        self.assertEqual(rates.output_per_million, 2.50)

    def test_lite_model_does_not_take_the_flash_rate(self) -> None:
        self.assertEqual(rates_for_model("gemini-3.5-flash-lite").output_per_million, 2.50)
        self.assertEqual(rates_for_model("gemini-3.5-flash").output_per_million, 9.00)

    def test_gemini_4_rates(self) -> None:
        self.assertEqual(rates_for_model("gemini-4-hydrogen").output_per_million, 7.50)
        self.assertEqual(rates_for_model("gemini-4-carbon").output_per_million, 20.00)

    def test_estimate_cost_math(self) -> None:
        # 10k in, 5k out @ 2.5 flash-lite list prices
        cost = estimate_cost_usd(
            model="gemini-2.5-flash-lite",
            input_tokens=10_000,
            output_tokens=5_000,
        )
        expected = (10_000 / 1_000_000 * 0.10) + (5_000 / 1_000_000 * 0.40)
        self.assertAlmostEqual(cost, expected, places=8)

    def test_usd_to_micros(self) -> None:
        self.assertEqual(usd_to_micros(0.012345), 12_345)


if __name__ == "__main__":
    unittest.main()
