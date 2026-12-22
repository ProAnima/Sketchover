# The Linux builder of every product (packaging/README.md). packaging/linux.mjs builds it and runs
# the product's build in it; the sources are mounted, never copied.
#
#   base     the package tools and the validators of the .desktop file and the AppStream metainfo
#   tauri    base, WebKitGTK 4.1, Node and Rust: what `tauri build` needs
#   flutter  base, GTK and Flutter: what `flutter build linux` needs
#
# PACKAGES and PPA are the product's own additions, last, so products share every layer above.
# Ubuntu 22.04 is the oldest supported system: what it links runs on glibc 2.35 and newer (Ubuntu
# 22.04, Debian 12, Fedora 36). Everything fetched is pinned by hash (sec-rel-fetch, sec-dep-image);
# to move the base: docker buildx imagetools inspect ubuntu:22.04
FROM ubuntu:22.04@sha256:f8094bc50f643efc04935a4bc01e4050c7e117cfaefc6653c8215aa876f7762f AS base
ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl file git gnupg software-properties-common unzip xz-utils \
      build-essential pkg-config dpkg-dev rpm cpio desktop-file-utils appstream \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /work

FROM base AS tauri
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      libwebkit2gtk-4.1-dev librsvg2-dev libayatana-appindicator3-dev libxdo-dev libssl-dev patchelf xdg-utils \
 && rm -rf /var/lib/apt/lists/*
# https://nodejs.org/dist/v<version>/SHASUMS256.txt
ARG NODE_VERSION=24.13.0
ARG NODE_SHA256=e798599612f4bb71333a3397ab0d095fd62214e115aea45aa858a145fc72d67e
RUN curl -fsSL --retry 5 --retry-all-errors -o /tmp/node.tar.xz "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
 && echo "${NODE_SHA256}  /tmp/node.tar.xz" | sha256sum -c - \
 && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 \
 && rm /tmp/node.tar.xz
# https://static.rust-lang.org/rustup/archive/<version>/x86_64-unknown-linux-gnu/rustup-init.sha256
ARG RUSTUP_VERSION=1.28.2
ARG RUSTUP_SHA256=20a06e644b0d9bd2fbdbfd52d42540bdde820ea7df86e92e533c073da0cdd43c
ARG RUST_TOOLCHAIN=stable
ENV RUSTUP_HOME=/usr/local/rustup CARGO_HOME=/usr/local/cargo PATH=/usr/local/cargo/bin:$PATH
RUN curl -fsSL --retry 5 --retry-all-errors -o /tmp/rustup-init "https://static.rust-lang.org/rustup/archive/${RUSTUP_VERSION}/x86_64-unknown-linux-gnu/rustup-init" \
 && echo "${RUSTUP_SHA256}  /tmp/rustup-init" | sha256sum -c - \
 && chmod +x /tmp/rustup-init \
 && /tmp/rustup-init -y --no-modify-path --profile minimal --default-toolchain "${RUST_TOOLCHAIN}" \
 && rm /tmp/rustup-init
# The AppImage tools are AppImages themselves, and a container has no FUSE.
ENV APPIMAGE_EXTRACT_AND_RUN=1
ARG PPA=
ARG PACKAGES=
RUN if [ -n "${PPA}${PACKAGES}" ]; then \
      for ppa in ${PPA}; do add-apt-repository -y "$ppa" || exit 1; done \
      && apt-get update && apt-get install -y --no-install-recommends ${PACKAGES} \
      && rm -rf /var/lib/apt/lists/*; \
    fi

FROM base AS flutter
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      clang cmake ninja-build libgtk-3-dev libayatana-appindicator3-dev liblzma-dev libstdc++-12-dev \
 && rm -rf /var/lib/apt/lists/*
# https://storage.googleapis.com/flutter_infra_release/releases/releases_linux.json
ARG FLUTTER_VERSION=3.50.1
ARG FLUTTER_SHA256=4ad17fc8462fbcef2ba19ff4a78c0a16b7147fde1add8578e267ea62cdb92678
RUN curl -fsSL --retry 5 --retry-all-errors -o /tmp/flutter.tar.xz "https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_${FLUTTER_VERSION}-stable.tar.xz" \
 && echo "${FLUTTER_SHA256}  /tmp/flutter.tar.xz" | sha256sum -c - \
 && tar -xJf /tmp/flutter.tar.xz -C /opt \
 && rm /tmp/flutter.tar.xz \
 && git config --system --add safe.directory /opt/flutter
ENV PATH=/opt/flutter/bin:$PATH
RUN flutter config --no-analytics --enable-linux-desktop \
 && flutter precache --linux --no-android --no-ios --no-web
ARG PPA=
ARG PACKAGES=
RUN if [ -n "${PPA}${PACKAGES}" ]; then \
      for ppa in ${PPA}; do add-apt-repository -y "$ppa" || exit 1; done \
      && apt-get update && apt-get install -y --no-install-recommends ${PACKAGES} \
      && rm -rf /var/lib/apt/lists/*; \
    fi
