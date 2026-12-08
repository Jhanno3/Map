# Backend image for Render (research.md R12): Django + gunicorn, static files by WhiteNoise.
# Build from backend/:  docker build -t truck-routing-api backend

# --- build: install the project and its dependencies into a virtualenv ---------------------
FROM python:3.12-slim AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /venv
ENV PATH="/venv/bin:$PATH"
WORKDIR /src
COPY pyproject.toml ./
COPY config ./config
COPY trips ./trips
RUN pip install .

# --- run: only the virtualenv and the app, as a non-root user -------------------------------
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/venv/bin:$PATH" \
    DJANGO_SETTINGS_MODULE=config.settings.prod \
    PORT=8000
RUN useradd --system --create-home --uid 10001 app
WORKDIR /app
COPY --from=build /venv /venv
COPY manage.py start.sh ./
COPY config ./config
COPY trips ./trips
# collectstatic only needs settings, not the real secrets or database.
RUN DJANGO_SECRET_KEY=build-only DATABASE_URL=sqlite:////tmp/build.db \
    python manage.py collectstatic --noinput \
    && chmod 0555 start.sh
USER app
EXPOSE 8000
CMD ["./start.sh"]
