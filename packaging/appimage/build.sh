#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$PWD
[[ $(uname -m) == x86_64 ]] || { echo 'This recipe targets x86_64.' >&2; exit 1; }
while read -r package; do
    rpm -q "$package" >/dev/null || { echo "Missing pinned package: $package" >&2; exit 1; }
done < packaging/appimage/fedora44.lock
mkdir -p dist/tools
fetch() {
    local name=$1 url=$2 checksum=$3
    [[ -f "dist/tools/$name" ]] || curl --fail --location --retry 2 "$url" -o "dist/tools/$name"
    echo "$checksum  dist/tools/$name" | sha256sum --check
    chmod +x "dist/tools/$name"
}
fetch linuxdeploy-x86_64.AppImage \
    https://github.com/linuxdeploy/linuxdeploy/releases/download/1-alpha-20251107-1/linuxdeploy-x86_64.AppImage \
    c20cd71e3a4e3b80c3483cef793cda3f4e990aca14014d23c544ca3ce1270b4d
fetch linuxdeploy-plugin-qt-x86_64.AppImage \
    https://github.com/linuxdeploy/linuxdeploy-plugin-qt/releases/download/1-alpha-20250213-1/linuxdeploy-plugin-qt-x86_64.AppImage \
    15106be885c1c48a021198e7e1e9a48ce9d02a86dd0a1848f00bdbf3c1c92724
fetch patchelf-0.19.2-x86_64.tar.gz \
    https://github.com/NixOS/patchelf/releases/download/0.19.2/patchelf-0.19.2-x86_64.tar.gz \
    2abdc34fbe949c995a1baa4ec310896a085588a45a99cd0d726851bdfac2a4bb
mkdir -p dist/tools/patchelf
tar -xzf dist/tools/patchelf-0.19.2-x86_64.tar.gz -C dist/tools/patchelf
export PATCHELF="$root/dist/tools/patchelf/bin/patchelf"
cmake -S . -B dist/appimage-build -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DBUILD_TESTING=OFF -DDEKKI_REQUIRE_WEBENGINE=ON -DCMAKE_INSTALL_PREFIX=/usr
cmake --build dist/appimage-build --parallel 2
rm -rf dist/AppDir
DESTDIR="$root/dist/AppDir" cmake --install dist/appimage-build
# secret-tool is executed by the keyring adapter and must travel with the app.
install -Dm755 /usr/bin/secret-tool dist/AppDir/usr/bin/secret-tool
export NO_STRIP=1 APPIMAGE_EXTRACT_AND_RUN=1 QMAKE=/usr/bin/qmake6
export QML_SOURCES_PATHS="$root/qml"
export EXTRA_PLATFORM_PLUGINS='libqwayland.so;libqoffscreen.so'
export OUTPUT="$root/dist/Dekki-x86_64.AppImage"
"$root/dist/tools/linuxdeploy-x86_64.AppImage" --appdir "$root/dist/AppDir" \
    --executable /usr/bin/secret-tool --plugin qt \
    --desktop-file packaging/io.github.LyKhoris.Dekki.desktop \
    --icon-file packaging/io.github.LyKhoris.Dekki.svg --output appimage
rpm -qa | LC_ALL=C sort > dist/appimage-build-rpms.txt
