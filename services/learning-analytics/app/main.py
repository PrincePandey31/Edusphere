from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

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


from .phase7 import router

app.include_router(router)


@app.exception_handler(RequestValidationError)
async def invalid_request(_request, _error):
    return JSONResponse(status_code=422, content={"detail": "Invalid request data"})

from .phase9 import router as ai_router
app.include_router(ai_router)
