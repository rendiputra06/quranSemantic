"""Public Semantic Playground API endpoints (rate-limited, anti-DoS, zero-pickle)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.schemas.common import ApiResponse
from app.schemas.playground import (
    IndexingSimulateRequest,
    IndexingSimulateResponse,
    ModelInspectRequest,
    ModelInspectResponse,
    NeighborsResponse,
    PlaygroundModelType,
    PlaygroundSimulateRequest,
    PlaygroundSimulateResponse,
    VectorDetailResponse,
    VectorExplorerResponse,
)
from app.services import playground_service

router = APIRouter(
    prefix="/playground",
    tags=["playground"],
    dependencies=[Depends(rate_limit("playground", 30, 60))],
)


@router.post("/simulate", response_model=ApiResponse[PlaygroundSimulateResponse])
def simulate_pipeline(
    payload: PlaygroundSimulateRequest,
    db: Session = Depends(get_db),
) -> ApiResponse[PlaygroundSimulateResponse]:
    return ApiResponse(data=playground_service.run_simulation(db, payload))


@router.get("/neighbors", response_model=ApiResponse[NeighborsResponse])
def get_word_neighbors(
    word: str = Query(..., min_length=1, max_length=60),
    model: PlaygroundModelType = Query(default="word2vec"),
) -> ApiResponse[NeighborsResponse]:
    return ApiResponse(data=playground_service.get_neighbors(word, model))


@router.post(
    "/indexing/simulate", response_model=ApiResponse[IndexingSimulateResponse]
)
def simulate_indexing(
    payload: IndexingSimulateRequest,
    db: Session = Depends(get_db),
) -> ApiResponse[IndexingSimulateResponse]:
    return ApiResponse(data=playground_service.run_indexing_simulation(db, payload))


@router.get("/vectors", response_model=ApiResponse[VectorExplorerResponse])
def list_vectors(
    model: PlaygroundModelType = Query(default="word2vec"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=25),
    search: str = Query(default="", max_length=100),
    match_word: str = Query(default="", max_length=60),
    db: Session = Depends(get_db),
) -> ApiResponse[VectorExplorerResponse]:
    data = playground_service.query_vector_explorer(
        db,
        model=model,
        page=page,
        page_size=page_size,
        search=search,
        match_word=match_word,
    )
    return ApiResponse(data=data)


@router.post("/inspect", response_model=ApiResponse[ModelInspectResponse])
def inspect_models(
    payload: ModelInspectRequest,
    db: Session = Depends(get_db),
) -> ApiResponse[ModelInspectResponse]:
    return ApiResponse(
        data=playground_service.inspect_model_comparison(db, payload),
        message="Inspeksi perbandingan model selesai.",
    )


@router.get(
    "/vectors/{surah_number}/{verse_number}",
    response_model=ApiResponse[VectorDetailResponse],
)
def get_vector_detail(
    surah_number: int = Path(..., ge=1, le=114),
    verse_number: int = Path(..., ge=1, le=286),
    model: PlaygroundModelType = Query(default="word2vec"),
    match_word: str = Query(default="", max_length=60),
    db: Session = Depends(get_db),
) -> ApiResponse[VectorDetailResponse]:
    data = playground_service.get_vector_detail(
        db,
        surah_number,
        verse_number,
        model=model,
        match_word=match_word,
    )
    return ApiResponse(data=data)


@router.post("/inspect", response_model=ApiResponse[ModelInspectResponse])
def inspect_models(
    payload: ModelInspectRequest,
    db: Session = Depends(get_db),
) -> ApiResponse[ModelInspectResponse]:
    return ApiResponse(
        data=playground_service.inspect_model_comparison(db, payload),
        message="Inspeksi perbandingan model selesai.",
    )

