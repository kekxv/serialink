# Serialink

[中文](#中文) · [English](#english) · [Releases](https://github.com/kekxv/serialink/releases/latest)

## 中文

Serialink 是一款浏览器串口工作台，支持串口助手、Shell、协议识别、实时图表和加密分享。请使用桌面版 Chrome 或 Edge，通过 localhost 或 HTTPS 访问。没有硬件也可以点击“体验模拟串口”。

### Docker Compose 快速启动

从 [最新版本](https://github.com/kekxv/serialink/releases/latest) 下载 `serialink-docker-v<版本号>.zip`，解压一次，在 `docker-compose.yaml` 所在目录运行以下命令。

```sh
docker compose up -d
```

打开 http://localhost:8080 。也可以用 `sh start.sh` 启动。升级前运行 `docker compose down`，解压新版本，保留原有 `.env` 后重新启动。

需要 Docker 和 Compose v2。官方 `node:22-alpine` 镜像只读挂载解压目录。网页位于 `webroot/`，`server.mjs` 已包含 WebSocket 服务端库 `ws`。无需构建镜像、安装 npm 依赖或映射串口设备。串口由浏览器打开。

### 远程访问

默认只监听本机。远程使用时，请配置 HTTPS 反向代理，将全站请求转发到本机 8080 端口，保留 Origin 请求头，并为 `/link/` 启用 WebSocket Upgrade。启动前在部署目录创建 `.env`，将示例域名替换为实际公开地址。

```dotenv
PUBLIC_ORIGIN=https://serial.example.com
BIND_ADDRESS=127.0.0.1
PORT=8080
RELAY=true
```

跨主机访问可修改 `BIND_ADDRESS`，并通过防火墙限制来源。分享默认使用 WebRTC。启用中继后，分享者可勾选允许直连失败时回退到 WebSocket。`RELAY=false` 只保留 WebRTC 信令。

### 数据与权限

- 串口助手记录原始收发日志，支持 JSON、NMEA 0183 校验、CSV/ASCII 和常见的 Modbus RTU 读写帧 CRC 校验。私有协议需要自定义解码器。
- 数据分析按选定的整数或 float32 类型和字节序绘制最近 240 个接收样本。请根据设备协议确定字段位置、单位和比例。
- 分享密钥、模式和权限保存在 URL 的 `#` 片段中，浏览器不会将该片段发送给服务器。应用数据使用 AES-256-GCM 加密，认证信息包含会话、方向、序号和权限。完整链接即访问凭据，请仅发给可信的人。
- 默认只读。创建者可分别授权发送数据、修改参数、切换已授权的串口。创建者的浏览器执行权限检查，接收者无法为创建者授权新设备。

### Cloudflare 与用量限制

安装项目依赖后，登录 Wrangler 并运行 `npm run deploy`。Worker 使用 SQLite Durable Object，静态资源来自 `webroot/`。`wrangler.jsonc` 默认启用中继。自动部署需要 GitHub Actions secrets `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`，缺少任一项时跳过 Cloudflare 部署，版本发布仍可运行。

两种部署每天按 UTC 限制 2,000 次连接尝试和 300,000 条消息，房间最长 1 小时。Docker 单实例每条消息上限 60,000 字节，重启会清空房间和计数。Cloudflare 每帧最多 60,000 字符，计数持久化，批量预留可能使可用次数略低。账户额度由其他服务共享，应用限额无法保证整个账户不超额。请参考 [Cloudflare 计费说明](https://developers.cloudflare.com/durable-objects/platform/pricing/)。

### 开发与发布

使用 Node.js 22 运行 `npm ci` 和 `npm run dev`。`npm run build` 生成 `webroot/`，`npm run package:docker` 生成 `serialink-docker/`。

GitHub Actions 在 PR 和推送到 `main` 时构建并测试中继开关两种配置。推送到 `main` 且测试通过后，工作流读取 `package.json` 的 `version`。例如 `0.1.0` 对应 `v0.1.0`。若远端标签不存在，工作流为本次提交创建标签和 GitHub Release，直接附上 Actions 生成的单层 ZIP。已有标签时跳过发布。可用 `npm version patch --no-git-tag-version` 更新补丁版本，再提交两个包配置文件并推送。

## English

Serialink is a browser-based serial console with a shell, protocol inspection, live charts and encrypted sharing. Open it in desktop Chrome or Edge over HTTPS or localhost. To try it without hardware, select “体验模拟串口” (simulated port).

### Start with Docker Compose

Download `serialink-docker-v<version>.zip` from the [latest release](https://github.com/kekxv/serialink/releases/latest). Extract it once and run the following command from the directory containing `docker-compose.yaml`.

```sh
docker compose up -d
```

Open http://localhost:8080 or use `sh start.sh` to start the service. To upgrade, run `docker compose down`, extract the new version, keep your existing `.env` and start the service again.

Docker and Compose v2 are required. The official `node:22-alpine` image mounts the extracted directory read-only. The site lives in `webroot/`, and `server.mjs` includes the `ws` WebSocket library. No image build, npm install or device mapping is needed. The browser opens the serial port.

### Remote access

The service binds to loopback by default. For remote access, configure an HTTPS reverse proxy to forward all requests to local port 8080, preserve the Origin header and support WebSocket upgrades on `/link/`. Before startup, create a `.env` file in the deployment directory and replace the example origin with your public origin.

```dotenv
PUBLIC_ORIGIN=https://serial.example.com
BIND_ADDRESS=127.0.0.1
PORT=8080
RELAY=true
```

For access from another host, adjust `BIND_ADDRESS` and restrict incoming traffic with a firewall. Sharing uses WebRTC first. When relay support is enabled, hosts can allow WebSocket fallback if the direct connection fails. Set `RELAY=false` to keep only WebRTC signaling.

### Data and permissions

- The console logs raw traffic and recognizes JSON, NMEA 0183 checksums, CSV/ASCII and common Modbus RTU read/write frames with valid CRCs. Proprietary protocols require custom decoders.
- Charts show the latest 240 received samples using the selected integer or float32 format and byte order. Check the device protocol for field offsets, units and scaling.
- The URL fragment after `#` holds the key, mode and permissions. Browsers omit the fragment from HTTP requests. AES-256-GCM protects application data and authenticates session information, direction, sequence and permissions. Anyone with the full link can use it. Share it only with trusted recipients.
- Guests start with read-only access. Hosts can separately allow sending data, changing settings and switching between authorized ports. The host browser enforces permissions. Guests cannot authorize new devices on the host.

### Cloudflare and usage limits

Install project dependencies, sign in to Wrangler and run `npm run deploy`. The Worker uses a SQLite-backed Durable Object and serves static files from `webroot/`. Relay support is enabled in `wrangler.jsonc`. Automated deployment requires the GitHub Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. If either is missing, Actions skips Cloudflare deployment. Release publishing runs independently.

Both deployments limit connection attempts to 2,000 and messages to 300,000 per UTC day. Rooms last up to one hour. Each Docker instance accepts up to 60,000 bytes per message and resets rooms and counters on restart. Cloudflare accepts up to 60,000 characters per frame and persists counters. Batch reservations may reduce available capacity. Other services share account quotas, so these limits cannot guarantee account-wide free usage. See [Cloudflare pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).

### Development and releases

With Node.js 22, run `npm ci` and `npm run dev`. Run `npm run build` to generate `webroot/` or `npm run package:docker` to generate `serialink-docker/`.

GitHub Actions builds and tests both relay settings on pull requests and pushes to `main`. After a successful build on a push to `main`, the workflow reads `version` from `package.json`. For example, `0.1.0` maps to `v0.1.0`. If the remote tag is missing, Actions creates the tag at the tested commit and publishes a GitHub Release with the original Actions ZIP attached. Existing tags skip publication. For a patch release, run `npm version patch --no-git-tag-version`, commit both package files and push.
