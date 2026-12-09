from fastapi import FastAPI

app = FastAPI(
    title="EduSphere Learning Analytics",
    version="0.1.0"
)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "learning-analytics"
    }


@app.get("/ready")
def ready():
    return {"status": "ready"}
