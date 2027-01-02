FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y python3 python3-venv
WORKDIR /app
COPY . .
RUN python3 -m venv /venv && /venv/bin/pip install -r analytics/requirements.txt
RUN cd server && npm install --omit=dev
ENV PATH="/venv/bin:$PATH" NODE_ENV=production
CMD ["node", "server/server.js"]
