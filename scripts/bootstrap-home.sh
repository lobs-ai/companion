#!/bin/bash
set -e

HOME_DIR="${HOME}/.lobs-companion"

echo "Bootstrapping ~/.lobs-companion/ home directory..."

mkdir -p "${HOME_DIR}/sessions"
mkdir -p "${HOME_DIR}/memory"
mkdir -p "${HOME_DIR}/projects"
mkdir -p "${HOME_DIR}/run"

if [ ! -f "${HOME_DIR}/keys.json" ]; then
    echo '{"anthropic":"","openai":"","openrouter":""}' > "${HOME_DIR}/keys.json"
    chmod 600 "${HOME_DIR}/keys.json"
    echo "Created keys.json (chmod 600)"
else
    echo "keys.json already exists"
fi

chmod 700 "${HOME_DIR}/run"

echo "Done. Home directory layout:"
ls -la "${HOME_DIR}"
