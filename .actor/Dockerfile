FROM apify/actor-node:20

COPY --chown=myuser package*.json ./
COPY --chown=myuser scripts/verify-sdk-parser-compat.cjs ./scripts/
RUN npm ci --include=dev

COPY --chown=myuser tsconfig.json ./
COPY --chown=myuser src ./src
RUN npm run build && npm prune --omit=dev --ignore-scripts && node scripts/verify-sdk-parser-compat.cjs --check

CMD ["npm", "start", "--silent"]
