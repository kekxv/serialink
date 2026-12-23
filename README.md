# Serialink

浏览器串口工作台，包含 Web Serial、串口助手、Shell、协议识别、实时数值图表、加密分享和可选 Cloudflare Durable Objects 转发。

## 本地运行

    npm install
    npm run dev

Web Serial 需要 Chrome / Edge 和 HTTPS 或 localhost。无设备时点“体验模拟串口”。

串口助手记录原始收发日志。协议识别页目前识别可见文本中的 JSON、NMEA 0183 校验和、CSV/ASCII，以及 CRC 正确的常见 Modbus RTU 读写帧。它不是通用协议猜测器，二进制私有协议需要按设备协议补充解码器。数据分析页把 RX 字节按用户选择的整数或 float32 类型和字节序解释，绘制最近 240 个样本的曲线。量纲、比例系数、帧头或字段偏移应按设备协议设定，目前没有自动理解设备语义。

## Docker Compose 自托管

在 GitHub Actions 的构建页面下载 `serialink-docker` 产物，解压一次，在包含 `docker-compose.yaml` 的目录运行以下命令。

    sh start.sh

等效命令为 `docker compose up -d`。浏览器打开 http://localhost:8080 。停止服务用 `docker compose down`。更新时先停止服务，解压新版本后重新运行启动脚本。

需要 Docker 和 Compose v2。Compose 直接使用官方 `node:22-alpine` 镜像，只读挂载解压目录。首次启动可能需要拉取镜像。打包时会将 WebSocket 服务端库 `ws` 合并到 `server.mjs`，部署时无需 Dockerfile、node_modules、npm 或 Cloudflare 凭据。串口由访问网页的浏览器打开，无需映射容器设备。

默认只监听本机。远程使用请在反向代理上配置 HTTPS，将全站请求转发到本机 8080 端口，支持 `/link/` 的 WebSocket Upgrade，并保留 Origin 请求头。在部署目录创建 `.env`，将下方示例域名改成实际公开地址，再启动。

    PUBLIC_ORIGIN=https://serial.example.com
    BIND_ADDRESS=127.0.0.1
    PORT=8080
    RELAY=true

需要跨主机访问后端时可调整 BIND_ADDRESS，并通过防火墙限制来源。`RELAY=false` 只保留 WebRTC 信令。启用时分享者可选择允许 WebRTC 失败后回退到 WebSocket。单实例每天 UTC 零点重置 2,000 次连接尝试和 300,000 条消息的限额，单条上限 60,000 字节，房间最长 1 小时。自托管的房间和计数保存在进程内，重启会清空。

从源码生成同样的目录可运行 `npm ci` 和 `npm run package:docker`，输出位于 `serialink-docker/`。GitHub Actions 直接上传目录，由平台自动压缩一次。

## Cloudflare 部署

    npm run deploy

需先登录 Wrangler 并在 Cloudflare 配置 Workers / Durable Objects。免费版仅使用 SQLite-backed Durable Object。当前 wrangler.jsonc 启用 RELAY=true。勾选中继回退的分享会话会先尝试 WebRTC DataChannel 点对点传输，连接失败后才回退至 Cloudflare WebSocket。未勾选时只使用 WebRTC。中继链路中的应用数据仍由 Web Crypto AES-256-GCM 加密。

GitHub Actions 在 PR 和推送到 main 时构建。推送 main 还会部署 Worker。仓库设置中需要添加 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID` 两个 Actions secrets。

## 安全和权限

分享密钥、模式和权限放在 URL #fragment 中，浏览器不会在 HTTP 请求中传送 fragment。帧使用随机 nonce、递增序号、会话 ID、方向、模式和权限作为 AES-GCM 附加认证数据，因此篡改、重放和跨会话复制都会校验失败。密钥只在授权双方浏览器中。

创建者控制本地串口。只读是默认权限。写入授权由创建者在收到远端命令时强制检查。修改设置授权仅同步配置值，不会跨浏览器直接选择或打开创建者的串口。请只把链接发给可信对象。知道完整 URL hash 的人拥有链接 bearer 权限。

## Cloudflare 免费额度控制

Worker 对 Durable Object 设置保守的总额度，限制最多 2,000 次新建/加入连接及 300,000 条消息帧/UTC 日，单帧最大 60,000 字符（约 60 KB），房间最长 1 小时。同一全局房间状态通过 SQLite 持久化额度计数，Worker 重启不能清零。Cloudflare 免费计划 Durable Objects 还有 100,000 次请求/天、13,000 GB-s/天等账户总限额。双向数据各作为入站消息计费，Cloudflare 对 DO WebSocket 消息按 20:1 折算请求。阈值是本项目上限，其他 Worker 和账户用量仍共用配额，无法由应用保证账户总用量不超额。若预计多人长期使用，请关闭 relay，或选用带硬性成本上限的平台/自托管 TURN 服务。Cloudflare 定价会变化，上线前应复查官方 Durable Objects pricing 页面 https://developers.cloudflare.com/durable-objects/platform/pricing/。
