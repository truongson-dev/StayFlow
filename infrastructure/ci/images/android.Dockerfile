# Android build and JVM tests only: no emulator or system image.
FROM 100.95.210.7:3000/phucbruh/stayflow-ci@sha256:a5b1b03419857cee8ddb5ef1a70bd09c3b0fb3705f1db02b55e1f64377de7a29
USER root
RUN apt-get update && apt-get install -y --no-install-recommends openjdk-21-jdk-headless unzip ninja-build && rm -rf /var/lib/apt/lists/*
ENV JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ANDROID_HOME=/opt/android-sdk ANDROID_SDK_ROOT=/opt/android-sdk
ENV PATH="/opt/android-sdk/cmdline-tools/latest/bin:/opt/android-sdk/platform-tools:/usr/lib/jvm/java-21-openjdk-amd64/bin:${PATH}"
RUN curl -fsSL https://nodejs.org/dist/v24.15.0/SHASUMS256.txt -o /tmp/node.sha && curl -fsSL https://nodejs.org/dist/v24.15.0/node-v24.15.0-linux-x64.tar.xz -o /tmp/node-v24.15.0-linux-x64.tar.xz && cd /tmp && grep ' node-v24.15.0-linux-x64.tar.xz$' node.sha | sha256sum -c - && tar -xJf node-v24.15.0-linux-x64.tar.xz --strip-components=1 -C /usr/local && rm node.sha node-v24.15.0-linux-x64.tar.xz && npm install -g pnpm@11.25.0
RUN curl -fsSL https://dl.google.com/android/repository/commandlinetools-linux-15859902_latest.zip -o /tmp/android.zip && echo '4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583  /tmp/android.zip' | sha256sum -c - && mkdir -p /opt/android-sdk/cmdline-tools && unzip -q /tmp/android.zip -d /opt/android-sdk/cmdline-tools && mv /opt/android-sdk/cmdline-tools/cmdline-tools /opt/android-sdk/cmdline-tools/latest && rm /tmp/android.zip
RUN set +o pipefail; yes | sdkmanager --licenses >/dev/null
RUN sdkmanager 'platform-tools' 'platforms;android-36' 'build-tools;36.0.0' 'ndk;27.1.12297006' 'cmake;3.22.1'
ENV PATH="/usr/local/bin:${PATH}"
SHELL ["/bin/bash", "-e", "-o", "pipefail", "-c"]
RUN test "$(node --version)" = v24.15.0 && java -version && test ! -e /opt/android-sdk/emulator

# Harden parsing of locally generated JUnit reports.
RUN apt-get update && apt-get install -y --no-install-recommends python3-defusedxml && rm -rf /var/lib/apt/lists/* && python3 -c 'import defusedxml.ElementTree'
