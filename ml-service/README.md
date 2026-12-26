# FinFlow AI — ML Forecasting Service (Amazon Chronos-Bolt ONNX)

FastAPI microservice running Hugging Face's pretrained **Amazon Chronos-Bolt** (`amazon/chronos-bolt-tiny`) via lightweight CPU **ONNX Runtime** (<200 MB RAM — Render Free Tier compatible).

- **Pretrained ONNX Weights:** https://huggingface.co/camenngo/finflow-chronos-bolt-tiny-onnx
- **Endpoints:**
  - `GET /health` — Service & ONNX model status
  - `POST /predict` — Trend-decomposed zero-shot P10 / P50 / P90 cash flow forecast + honest out-of-sample backtest metrics
