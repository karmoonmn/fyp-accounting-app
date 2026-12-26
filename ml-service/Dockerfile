FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

ENV CHRONOS_MODEL_ID=amazon/chronos-bolt-tiny \
    CHRONOS_ONNX_URL=https://huggingface.co/camenngo/finflow-chronos-bolt-tiny-onnx/resolve/main/model.onnx \
    CHRONOS_ONNX_PATH=/app/.cache/chronos-bolt-tiny.onnx \
    PORT=8001

COPY main.py .

# Pre-download pretrained ONNX weights during build for instant cold starts
RUN python -c "import main; main._ensure_onnx_file()"

EXPOSE 8001

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8001}"]
