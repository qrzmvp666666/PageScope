# PageScope

语言：[English](README.md) | [简体中文](README.zh-CN.md)

PageScope 是一个可自托管的网站分析与收入归因平台，包含网站统计、会话回放、漏斗分析、
用户路径、共享仪表板、数据导入与导出，以及来自 Stripe、LemonSqueezy、Polar、Dodo、Yolfi
或手动付款接口的客户收入数据。

本项目基于 [Talivia 开源版](https://github.com/talivia-group/talivia) 独立维护，保留
[LICENSE](LICENSE) 中的原作者版权声明和 MIT 许可证。PageScope 的独立仓库为
[qrzmvp666666/PageScope](https://github.com/qrzmvp666666/PageScope)。

![PageScope 仪表板](./public/talivia-gh-main.png)

## 文档

请先参阅下方的部署说明。继承的集成功能可参考 [Talivia 上游文档](https://talivia.com/docs)。
Talivia 托管服务与 PageScope 相互独立，本仓库不提供这些托管服务。

## 本地开发

环境要求：Node.js 22 LTS 或 24 LTS、pnpm 10 或更高版本，以及一个空的 PostgreSQL 数据库。

```bash
cp .env.example .env
openssl rand -hex 32
```

将生成的值填入 `APP_SECRET`，然后安装依赖、执行数据库迁移并启动 PageScope：

```bash
pnpm install --frozen-lockfile
pnpm exec prisma migrate deploy
pnpm dev
```

打开 `http://localhost:3000`，使用以下信息登录：

- 用户名：`admin`
- 密码：`admin`

登录后请立即在 **设置 → 账户** 中修改此初始密码。管理员可以在同一账户页面创建其他使用
用户名和密码登录的账户，并更改其角色。系统绝不会显示密码哈希；每位用户需自行修改密码。

常用检查命令：

```bash
pnpm lint
pnpm test
pnpm build
```

初始迁移仅适用于空数据库。目前无法从 Talivia 托管版数据库迁移到此版本。

## 配置

PageScope 有两项必填配置和一项可选集成：

| 变量 | 是否必填 | 用途 |
| --- | --- | --- |
| `DATABASE_URL` | 是 | PostgreSQL 数据库连接字符串。 |
| `APP_SECRET` | 是 | 至少 32 字节的随机值，用于对会话进行签名并加密已保存的服务商凭据。 |
| `COINGECKO_API_KEY` | 否 | 启用加密货币汇率换算。 |

未配置 CoinGecko 或 CoinGecko 暂时不可用时，应用仍可正常使用。

## 首次设置

1. 在 PageScope 中创建一个网站。
2. 将该网站的追踪代码片段复制到您的网站中。
3. 确认仪表板上出现一次访问记录。
4. 如有需要，在网站设置中启用会话回放。
5. 在 **网站设置 → 付款** 中连接客户收入来源。

支持的收入来源包括 Stripe、LemonSqueezy、Polar、Dodo、Yolfi 和手动付款接口。系统会保留
订阅生命周期、退款、争议以及首次接触和最终接触归因数据。

付款服务商的网络回调地址会根据传入请求的来源自动生成。通过反向代理运行 PageScope 时，请转发
原始的 `Host` 和 `X-Forwarded-Proto` 请求头。

## Docker

环境要求：安装了 Docker Compose 的 Docker Engine。

```bash
cp .env.example .env
openssl rand -hex 32
```

将生成的值填入 `APP_SECRET`，然后启动 PageScope：

```bash
docker compose up --build -d
docker compose ps
```

打开 `http://localhost:3000` 并立即修改初始 `admin` 密码。容器会在应用启动前自动执行开源版的
数据库迁移。

## 备份与升级

升级前，请备份 PostgreSQL 数据库和所有与部署相关的存储。使用 Compose 部署时，可通过以下
命令创建数据库逻辑备份：

```bash
docker compose exec -T postgres pg_dump -U talivia -d talivia_oss > talivia-backup.sql
```

后续版本会在 `prisma/migrations` 中添加按顺序执行的迁移。使用
`pnpm exec prisma migrate deploy` 应用迁移；应用容器会在启动时自动执行此命令。切勿修改已经
应用到持久化数据库的迁移。

## 安全与贡献

请参阅 [SECURITY.md](SECURITY.md) 了解安全漏洞报告方式和部署指南，并参阅
[CONTRIBUTING.md](CONTRIBUTING.md) 了解开发协作流程。

PageScope 采用 [MIT 许可证](LICENSE)。
