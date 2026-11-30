FROM node:22-alpine

WORKDIR /app
COPY gateway.mjs ./gateway.mjs

ENV NODE_ENV=production \
    GATEWAY_PORT=11435

EXPOSE 11435

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.GATEWAY_PORT||11435)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

USER node
CMD ["node", "gateway.mjs"]
