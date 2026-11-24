FROM golang:1.26-alpine@sha256:8ac98ca534ac3f51e1f420a1dd2c15e74c75cfa0f23f3ad27eb5d7236c349a0c AS builder
RUN apk add --no-cache make git
WORKDIR /src
COPY . .
RUN go test ./act/common/git -run TestPinnedActionCacheIsReadOnly -count=1 && go test ./act/runner -run TestSharedActionCopyKeepsGitIgnore -count=1
RUN go test ./internal/pkg/report ./internal/pkg/secretmask ./act/runner -run 'TestReporter.*|TestMaskVariants|TestSecretMaskEscapedBanner' -count=1
RUN go test ./internal/app/run -run 'TestTaskEnvs.*' -count=1
RUN make build
FROM gitea/act_runner@sha256:b5c35d6bdbb9bb25e531230bfc7cc663cb751406cbec90a2a891b85fea54de86
COPY --from=builder /src/act_runner /usr/local/bin/act_runner
