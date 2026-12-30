#!/usr/bin/env bash
# 将本仓库的电路渲染核心同步到 nvim-md-preview，并可重新构建、测试和安装到本机。
set -euo pipefail

scriptDir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sourceRoot="$(cd "$scriptDir/.." && pwd)"
dataDir="${XDG_DATA_HOME:-$HOME/.local/share}/nvim"
targetDir="${NVIM_MD_PREVIEW_DIR:-$sourceRoot/../nvim-md-preview}"
installBinary="${NVIM_MD_PREVIEW_BINARY:-$dataDir/nvim-md-preview/nvim-md-preview}"
lazyDir="${NVIM_MD_PREVIEW_LAZY_DIR:-$dataDir/lazy/nvim-md-preview}"
runTest=false
runInstall=false

printUsage() {
    cat <<'EOF'
用法：scripts/sync-nvim-md-preview.sh [选项]

将 circuit_md/src/*.js 同步到 nvim-md-preview 的 src/preview/circuit/，
并自动去掉 renderer.js 中不适配预览页面的内联尺寸样式。

选项：
  --target DIR    指定 nvim-md-preview 仓库路径（默认 ../nvim-md-preview）
  --test          同步后运行 cargo 测试、clippy 和 SPICE 相关的 Playwright 测试
  --install       构建发布版二进制并安装到本机，同时同步 lazy.nvim 插件源码
  -h, --help      显示本帮助

环境变量：
  NVIM_MD_PREVIEW_DIR        同 --target
  NVIM_MD_PREVIEW_BINARY     本机二进制安装路径（默认 ~/.local/share/nvim/nvim-md-preview/nvim-md-preview）
  NVIM_MD_PREVIEW_LAZY_DIR   lazy.nvim 插件目录（默认 ~/.local/share/nvim/lazy/nvim-md-preview）
EOF
}

while (($# > 0)); do
    case "$1" in
        --target)
            if (($# < 2)); then
                echo "错误：--target 需要一个目录参数" >&2
                exit 1
            fi
            targetDir="$2"
            shift 2
            ;;
        --test)
            runTest=true
            shift
            ;;
        --install)
            runInstall=true
            shift
            ;;
        -h | --help)
            printUsage
            exit 0
            ;;
        *)
            echo "错误：未知参数 $1" >&2
            printUsage >&2
            exit 1
            ;;
    esac
done

if [[ ! -d "$targetDir" ]]; then
    echo "错误：找不到 nvim-md-preview 仓库：$targetDir" >&2
    exit 1
fi
targetDir="$(cd "$targetDir" && pwd)"

if [[ ! -f "$targetDir/Cargo.toml" || ! -f "$targetDir/src/server.rs" || ! -f "$targetDir/src/page.rs" ]]; then
    echo "错误：$targetDir 不是有效的 nvim-md-preview 仓库" >&2
    exit 1
fi

sourceDir="$sourceRoot/src"
requiredFiles=(index.js spice.js advanced.js symbols.js renderer.js)
for fileName in "${requiredFiles[@]}"; do
    if [[ ! -f "$sourceDir/$fileName" ]]; then
        echo "错误：缺少源文件 $sourceDir/$fileName" >&2
        exit 1
    fi
done

shopt -s nullglob
sourceFiles=("$sourceDir"/*.js)
shopt -u nullglob

# 新模块必须先在 nvim-md-preview 中注册内嵌和路由，否则页面会加载失败
missingFiles=()
for sourceFile in "${sourceFiles[@]}"; do
    fileName="$(basename "$sourceFile")"
    if ! grep -Fq "preview/circuit/$fileName" "$targetDir/src/page.rs" ||
        ! grep -Fq "/circuit/$fileName" "$targetDir/src/server.rs"; then
        missingFiles+=("$fileName")
    fi
done
if ((${#missingFiles[@]} > 0)); then
    echo "错误：以下模块尚未在 nvim-md-preview 中注册：" >&2
    for fileName in "${missingFiles[@]}"; do
        echo "  - $fileName：src/page.rs 需要内嵌 preview/circuit/$fileName，src/server.rs 需要路由 /circuit/$fileName" >&2
    done
    exit 1
fi

circuitDir="$targetDir/src/preview/circuit"
mkdir -p "$circuitDir"
cp "${sourceFiles[@]}" "$circuitDir/"

# 预览页面、全屏缩放和导出由外层 CSS 或属性控制尺寸，去掉源码里的内联限制
rendererFile="$circuitDir/renderer.js"
rendererTmp="${rendererFile}.tmp"
sed 's/ style="max-width:100%;height:auto"//g' "$rendererFile" >"$rendererTmp"
mv "$rendererTmp" "$rendererFile"

if ! command -v node >/dev/null 2>&1; then
    echo "错误：未找到 node，无法检查同步后的 JavaScript 语法" >&2
    exit 1
fi

for jsFile in "$circuitDir"/*.js; do
    node --check "$jsFile"
done
echo "已同步电路渲染核心到：$circuitDir"

if [[ "$runTest" == true ]]; then
    echo "==> 构建并测试 nvim-md-preview"
    (cd "$targetDir" && cargo build --release)
    (cd "$targetDir" && cargo test --release)
    (cd "$targetDir" && cargo clippy --release -- -D warnings)

    e2eDir="$targetDir/tests/e2e"
    if [[ ! -d "$e2eDir/node_modules" ]]; then
        echo "错误：未安装 Playwright 依赖，请先执行：" >&2
        echo "  cd \"$e2eDir\" && npm ci && npx playwright install chromium" >&2
        exit 1
    fi
    (cd "$e2eDir" && npx playwright test --grep "SPICE")
fi

if [[ "$runInstall" == true ]]; then
    echo "==> 构建发布版二进制"
    (cd "$targetDir" && cargo build --release)

    binaryFile="$targetDir/target/release/nvim-md-preview"
    install -d "$(dirname "$installBinary")"
    install -m 0755 "$binaryFile" "$installBinary"
    echo "已安装二进制：$installBinary（$("$installBinary" --version)）"

    if command -v rsync >/dev/null 2>&1; then
        if [[ -d "$lazyDir" ]]; then
            rsync -a \
                --exclude='.git' \
                --exclude='target' \
                --exclude='src/embedded_lib' \
                --exclude='tests/e2e/node_modules' \
                --exclude='tests/e2e/test-results' \
                --exclude='tests/e2e/playwright-report' \
                "$targetDir/" "$lazyDir/"
            echo "已同步插件源码：$lazyDir"
        else
            echo "未找到 lazy.nvim 插件目录，跳过源码同步：$lazyDir"
        fi
    else
        echo "警告：未找到 rsync，跳过 lazy.nvim 插件源码同步" >&2
    fi
fi
