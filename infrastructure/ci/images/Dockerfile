# Pin the base; update tools through backend/ci/install-tool.sh.
FROM docker.gitea.com/runner-images@sha256:fd911d7417bfbf0f454530e447da95b58001e1df41bbc5e1a8dd35d432575aae
USER root
RUN apt-get update && apt-get install -y --no-install-recommends python3-yaml util-linux zstd dotnet-runtime-8.0 && rm -rf /var/lib/apt/lists/*
COPY backend/ci/install-tool.sh /tmp/install-tool.sh
RUN RUNNER_TEMP=/opt/stayflow-ci RUNNER_TOOL_CACHE=/opt/stayflow-ci GITHUB_PATH=/tmp/ci-path GITHUB_ENV=/tmp/ci-env bash /tmp/install-tool.sh docker trivy gitleaks ktlint && rm -f /tmp/install-tool.sh /tmp/ci-path /tmp/ci-env
ENV PATH="/opt/stayflow-ci/backend-tools:${PATH}"
RUN python3 -c 'import yaml' && git --version && docker --version && trivy --version && gitleaks version

# setup-node reads this job-local image layer; no shared writable tool installation.
RUN curl -fsSL https://nodejs.org/dist/v24.15.0/SHASUMS256.txt -o /tmp/node.sha && curl -fsSL https://nodejs.org/dist/v24.15.0/node-v24.15.0-linux-x64.tar.xz -o /tmp/node-v24.15.0-linux-x64.tar.xz && cd /tmp && grep ' node-v24.15.0-linux-x64.tar.xz$' node.sha | sha256sum -c - && mkdir -p /opt/hostedtoolcache/node/24.15.0/x64 && tar -xJf node-v24.15.0-linux-x64.tar.xz --strip-components=1 -C /opt/hostedtoolcache/node/24.15.0/x64 && touch /opt/hostedtoolcache/node/24.15.0/x64.complete && rm node.sha node-v24.15.0-linux-x64.tar.xz
RUN dotnet --list-runtimes && /opt/hostedtoolcache/node/24.15.0/x64/bin/node --version

# Harden parsing of locally generated JUnit reports.
RUN apt-get update && apt-get install -y --no-install-recommends python3-defusedxml && rm -rf /var/lib/apt/lists/* && python3 -c 'import defusedxml.ElementTree'
