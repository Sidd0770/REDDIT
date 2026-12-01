# Hugging Face Spaces (Docker SDK, free CPU: 2 vCPU / 16 GB RAM). Listens on 7860.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    HF_HOME=/home/user/.cache/huggingface \
    PORT=7860

# Spaces run the container as uid 1000
RUN useradd -m -u 1000 user
USER user
ENV PATH=/home/user/.local/bin:$PATH
WORKDIR /home/user/app

COPY --chown=user requirements.txt .
# CPU-only torch wheel: ~200 MB instead of ~2.5 GB of CUDA libraries.
RUN pip install --no-cache-dir --user torch==2.7.1 --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir --user -r requirements.txt

# Bake the models into the image so a cold start doesn't re-download ~1.7 GB.
RUN python -c "from transformers import pipeline; pipeline('zero-shot-classification', model='facebook/bart-large-mnli'); from keybert import KeyBERT; KeyBERT()"

COPY --chown=user app.py .

EXPOSE 7860
CMD ["python", "app.py"]
