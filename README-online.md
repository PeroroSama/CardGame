# 小脚牌 在线版部署

## 已接入的功能

- 游客可直接游玩，进度保存在当前浏览器。
- 邮箱注册与登录由 Supabase Auth 处理。登录后自动恢复并同步云端进度。
- 本周单局榜按 UTC 周一重置。每个账号保留本周最高的一局分数。
- GitHub Pages 通过 Actions 发布静态网页。

## 配置 Supabase

1. 新建一个 Supabase 项目，在 SQL Editor 执行 `schema.sql`。
2. 在 Authentication 设置邮箱注册、邮箱验证和站点 URL。站点上线后，将 GitHub Pages 地址加入允许的 Redirect URLs。
3. 在 Supabase 项目设置中取得 Project URL 和 anon/publishable public key。
4. 在 GitHub 仓库 Settings → Secrets and variables → Actions 中添加：
   - Repository variable `SUPABASE_URL`：Project URL。
   - Repository secret `SUPABASE_ANON_KEY`：Supabase public anon key。
5. 推送到 `main` 后，Pages workflow 会生成 `backend-config.js` 并部署。也可以在 Actions 手动运行 workflow。

本机直接打开时，`backend-config.js` 为空，游客模式仍可用；登录和周榜会在 Supabase 配置完成后启用。

## 数据与校验

`game_saves` 使用 RLS，只允许账号读写自己的进度。`weekly_scores` 允许公开读取，写入仅通过 `submit_week_score` RPC，数据库按账号和 UTC 周次保留较高分数。

当前游戏计分仍在浏览器执行，排行榜 RPC 接收浏览器提交的单局总分；它限制为登录账号每周一条最高记录，但还不能抵抗修改客户端代码的作弊。要做到强校验，需要将牌局随机数和计分步骤迁移到服务端验证。
