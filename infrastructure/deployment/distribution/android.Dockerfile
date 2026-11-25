# Dedicated signing/upload job image. Never attach a PR runner's Docker socket.
ARG ANDROID_BASE=100.95.210.7:3000/phucbruh/stayflow-android-ci@sha256:88ae635eb65b352409aa9414ba99defbda9d962946387b0f396f97cb698e15ce
FROM ${ANDROID_BASE}
USER root
RUN apt-get update \
    && apt-get install -y --no-install-recommends ruby ruby-dev build-essential \
    && rm -rf /var/lib/apt/lists/* \
    && gem install fastlane --version 2.241.1 --no-document
RUN mkdir -p /opt/bundletool \
    && curl -fsSL https://github.com/google/bundletool/releases/download/1.18.3/bundletool-all-1.18.3.jar -o /opt/bundletool/bundletool.jar \
    && echo 'a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29  /opt/bundletool/bundletool.jar' | sha256sum -c -
ENV BUNDLETOOL_JAR=/opt/bundletool/bundletool.jar
ENV CI=true FASTLANE_SKIP_UPDATE_CHECK=1 FASTLANE_HIDE_CHANGELOG=1 FASTLANE_OPT_OUT_USAGE=1
RUN test "$(node --version)" = v24.15.0 \
    && test "$(pnpm --version)" = 11.25.0 \
    && fastlane --version | grep -F 'fastlane 2.241.1' \
    && java -jar "$BUNDLETOOL_JAR" version \
    && test -x "$ANDROID_HOME/build-tools/36.0.0/apksigner"
