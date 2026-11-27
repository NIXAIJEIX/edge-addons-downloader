# Edge CRX 下载器（浏览器扩展）

这个版本不向 Edge Add-ons 页面注入脚本，因此不受商店保护页面限制。

## 安装

1. 解压 `edge-crx-downloader-extension.zip`。
2. 在 Edge 打开 `edge://extensions/`。
3. 开启“开发人员模式”。
4. 点击“加载解压缩的扩展”。
5. 选择解压后的 `edge-extension` 文件夹。
6. 将“Edge CRX 下载器”固定到工具栏。

## 使用

点击工具栏上的下载箭头图标，可以：

- 识别当前打开的 Edge Add-ons 详情页并下载 CRX；
- 粘贴扩展 ID 或商店链接下载；
- 查看已安装扩展，并下载来自 Edge Add-ons 的项目。

CRX 文件来自微软官方端点：

```text
https://edge.microsoft.com/extensionwebstorebase/v1/crx
```

## 权限说明

- `downloads`：创建 CRX 下载任务。
- `tabs`：读取当前标签页 URL，以识别正在浏览的商店扩展 ID；不会读取页面内容。
- `management`：读取已安装扩展的名称、ID 和更新来源，以显示列表。代码不会启用、停用或卸载其他扩展。

扩展不上传数据，也不包含远程脚本。
