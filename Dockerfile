# 1️⃣ Node.js LTS 버전 (가벼운 버전)
FROM node:20-alpine

# 2️⃣ 컨테이너 내부 작업 디렉토리 설정
WORKDIR /app

# 3️⃣ package.json 복사 후 npm install (캐시 효율)
COPY package*.json ./
RUN npm install

# 4️⃣ 나머지 코드 복사
COPY . .

# 5️⃣ 포트 지정
EXPOSE 4000

# 6️⃣ 서버 실행
CMD ["node", "server.js"]
