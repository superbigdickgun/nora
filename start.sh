#!/bin/sh
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Install Node.js 18+ from https://nodejs.org/"; exit 1; }
if [ ! -d node_modules ]; then npm install || exit 1; fi
echo "Open http://localhost:3000"
npm start
