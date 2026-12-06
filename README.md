# AgentDesk

AgentDesk 为交易 agent 提供按次付费的 BTC 侦察摘要。既有项目包含侦察、策略、风控、交易员四角色。本场新增 Hedera 测试网 x402 支付服务和买方客户端。当前数据接口读取 JSON 文件，仓内附演示样本，侦察员的实时输出接入待完成。

## 已核实的链上证据（Hedera 测试网）

以下三笔均已在镜像节点与 HashScan 独立核对为 SUCCESS。卖方（AgentDesk）账户 `0.0.11597592`，买方账户 `0.0.11723135`。

| 项目 | 交易 | HashScan |
| --- | --- | --- |
| x402 收入：买方经 Blocky402 facilitator 付 0.001 ℏ 购买 BTC 侦察摘要 | `0.0.7162784@1796357975.757325295` | https://hashscan.io/testnet/transaction/0.0.7162784@1796357975.757325295 |
| Agent 自付成本：卖方付买方 1 ℏ，备注 `agent data cost` | `0.0.11597592@1796359807.495096864` | https://hashscan.io/testnet/transaction/0.0.11597592@1796359807.495096864 |
| 自主 DeFi 操作：Agent Kit 的 saucer-swap-plugin 以 AUTONOMOUS 模式先询价后兑换，1 ℏ → 52.612662 SAUCE（`0.0.1183558`），成交与报价一致 | `0.0.11597592@1796561145.243419211` | https://hashscan.io/testnet/transaction/0.0.11597592@1796561145.243419211 |

说明：本项目为单人（solo）构建。上述结算是测试网上端到端的自证闭环（自有买方付费、自有卖方收款并自付成本），不包装为外部客户收入或已盈利。下文 Day 2 记录保留了早期受网络阻断时的原始过程，与本节最终结果不一致处以本节为准。

## 本地搭建

1. 使用 Node.js 22 或更高版本。需要安装依赖时运行 `NPM_CONFIG_CACHE=/home/hatch/workspace/.npm-cache-hatch npm ci`。
2. 将测试网运营配置保存在权限为 `600` 的 `.hedera-testnet.json`。卖方默认为 `0.0.11597592`。运行 `node testnet-ledger.mjs create-buyer`，由运营账户创建初始余额为 50 测试 HBAR 的 ED25519 买方账户。脚本将买方账户 ID 和密钥写回本地配置。
3. 运行 `npm run serve`。服务启动时检查 Blocky402 是否通告 exact v2、`hedera:testnet` 和 fee payer `0.0.7162784`。运行 `curl -i http://127.0.0.1:4021/scout/btc` 查看 402 和 `PAYMENT-REQUIRED`。
4. 运行 `npm run buy`。客户端从本地配置读取买方 ED25519 密钥，成功时输出结算标识和数据。通过镜像节点查询 `/api/v1/transactions/<标识>`，核对 `result`、`transaction_hash` 及买卖双方转账。收录 HashScan 交易链接。
5. 结算确认后运行 `node testnet-ledger.mjs pay-cost`，从运营账户向买方付 1 测试 HBAR，备注 `agent data cost`。用同一镜像节点核验结果、交易哈希、转账和备注。若操作在记录交易 ID 后中断，账本脚本再次运行时查询该笔回执。若付费请求结果不明，先查询链上记录再发起新付款。

默认返回仓内 BTC 侦察样本。使用实时侦察数据时，可将 `SCOUT_DATA_FILE` 指向侦察员输出的 JSON 文件。

## 架构与经济模型

```mermaid
sequenceDiagram
    participant A as 买方 agent
    participant S as AgentDesk
    participant F as Blocky402 测试网
    participant H as Hedera 测试网
    S->>F: GET /supported
    A->>S: GET /scout/btc
    S-->>A: 402 PAYMENT-REQUIRED
    Note over A: 核对收款人、资源、网络、资产和价格，再签名
    A->>S: GET /scout/btc + PAYMENT-SIGNATURE
    S->>F: POST /verify
    S->>F: POST /settle
    F->>H: 共同签名并提交原生 HBAR 转账
    S-->>A: 200 + 数据 + PAYMENT-RESPONSE
```

报价固定为每条摘要 100,000 tinybar（0.001 测试 HBAR）。买方最多签一次并重试一次请求。卖方验签、结算均由 Blocky402 完成，预期收入为每次成功请求收到的转账额，账上成本按卖方 agent 自付交易或数据成本单列。当前为本地演示。主赛道的自主 DeFi 决策由后续接入的策略、风控和交易员处理。

使用原生 HBAR，因此无需 HTS association。将来采用测试网 HTS USDC 时，须先核实 token ID、精度及收款方的 association。

## Day 2 测试网证据

卖方为 `0.0.11597592`。买方账户 ID、运营账户当前余额均未核实。报价资产为原生测试 HBAR（`0.0.0`），金额为 0.001 HBAR。自付成本设计为 1 HBAR。

| 项目 | 状态 | 交易哈希 / HashScan |
| --- | --- | --- |
| 创建买方 | SDK 余额预检失败，未进入账户创建提交 | 未产生 |
| x402 收入 | 服务启动时无法访问 Blocky402，未发出结算请求 | 未产生 |
| Agent 自付成本 | 无已确认的买方账户，未提交 | 未产生 |

`npm run serve` 请求 Blocky402 `/supported` 时返回本地错误 `TypeError: fetch failed`，原因含 `connect EPERM`。请求 Blocky402 与镜像节点时，curl 经代理报 `Failed to connect to hatch-egress-proxy port 3128`。curl 直连两个域名均报 `Could not resolve host`。未获取到 HTTP 响应。SDK 的 ED25519 x402 签名已离线验证，Blocky402 对该签名的验收与链上结算仍待核实。

2026-12-04 续跑时，Blocky402 `/supported` 与 Hedera 测试网镜像节点的账户查询均无法连接 `hatch-egress-proxy:3128`（curl 退出码 7，未收到 HTTP 响应）。等待两分钟后重试一次，结果相同。本轮未提交买方开户、x402 结算或成本转账，未取得新链上证据。

## Day 2 七维自评

按 PRD 记载的 validate-submission 七个维度进行人工自评。评分工具和官方分数未核实。

| 维度 | 自评 | 依据 |
| --- | --- | --- |
| Innovation | 3/5 | 实现侦察摘要按次收费，独立 agent 的消费行为待验证。 |
| Feasibility | 2/5 | 离线验证 ED25519 签名及手续费账户校验，实际结算费用与买方付费意愿未核实。 |
| Execution | 2/5 | 已实现创建买方、付费请求和自付成本入口。真实结算及自主 DeFi 仍待完成。 |
| Integration | 2/5 | 已接入 Hedera SDK 与 Blocky402 exact v2 请求格式，测试网执行与 DeFi 集成待验证。 |
| Validation | 1/5 | 有本地签名检查，缺少镜像节点确认、独立买方反馈和实际收入。 |
| Success | 1/5 | 已定义收支验收标准，链上盈利与「一收一付」未成立。 |
| Pitch | 2/5 | README 有架构图、定价及操作步骤，缺少有真实交易证据的录屏。 |
