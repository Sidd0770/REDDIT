from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from transformers import pipeline
import uvicorn, torch, os
from keybert import KeyBERT

app = FastAPI(title="Post-Classifier")

class PostText(BaseModel):
    title: str = ""
    desc:  str = ""

LABELS = [
    "technology", "science", "gaming", "business",
    "sports", "health", "entertainment", "politics"
]

# bart-large-mnli only sees ~1024 tokens anyway; truncating long posts up front
# bounds inference time instead of letting one huge post stall the worker.
MAX_CHARS = int(os.getenv("MAX_CHARS", 2000))

# load once at boot
kw_model = KeyBERT()
classifier = pipeline(
    "zero-shot-classification",
    model="facebook/bart-large-mnli",
    device=0 if torch.cuda.is_available() else -1
)

def _text(post: PostText) -> str:
    return f"{post.title} {post.desc}".strip()[:MAX_CHARS]

def _topics(text: str) -> list[str]:
    keywords = kw_model.extract_keywords(
        text,
        keyphrase_ngram_range=(1, 2),
        stop_words='english',
        top_n=5
    )
    return [kw[0] for kw in keywords]

def _classify(text: str) -> dict:
    out = classifier(text, LABELS, multi_label=False)
    return {"category": out["labels"][0], "score": out["scores"][0]}

# NOTE: endpoints are plain `def`, not `async def`. Model inference is blocking CPU work;
# inside `async def` it ran on the event loop and froze the whole server (including
# /health) for every request. FastAPI runs `def` endpoints in a threadpool instead.

@app.get("/")
def home():
    return {"message": "FastAPI Post Classifier is running!"}

@app.post("/analyze")
def analyze(post: PostText):
    """Category + topics in one call (one HTTP round trip from the Node backend)."""
    text = _text(post)
    if not text:
        return {"category": None, "score": 0.0, "topics": []}
    try:
        return {**_classify(text), "topics": _topics(text)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Legacy endpoints, kept for backward compatibility.
@app.post("/topics")
def get_topics(data: PostText):
    try:
        return {"topics": _topics(_text(data))}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/classify")
def classify(post: PostText):
    try:
        return _classify(_text(post))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/health")
def health():
    return {"ok": True}

if __name__ == "__main__":
    uvicorn.run("app:app", host="0.0.0.0", port=int(os.getenv("PORT", 8000)))
