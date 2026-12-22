FROM python:3.12-slim
WORKDIR /app
COPY worker.py /app/worker.py
RUN chmod 0444 /app/worker.py
USER 65532:65532
ENTRYPOINT ["python", "-I", "-B", "-u", "/app/worker.py"]
