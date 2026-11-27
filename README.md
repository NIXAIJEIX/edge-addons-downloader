# Edge Add-ons 插件文件获取工具

这个工具从 **Microsoft Edge Add-ons 官方更新服务器**获取公开上架扩展的最新版 `.crx`。项目包含三种用法：

- `edge-extension/`：真正的 Edge 扩展，可识别当前商店页面、手动输入 ID，并列出已安装扩展（推荐桌面用户）。
- `edge_addon_downloader.py`：无第三方依赖的 Python 命令行工具，支持 URL、扩展 ID、批量下载及安全解压。
- `edge-addon-download.user.js`：仅供允许向 Edge Add-ons 页面注入脚本的其他 Chromium 浏览器使用；Microsoft Edge 会保护自己的扩展商店页面。

> 工具只访问微软官方地址 `https://edge.microsoft.com/extensionwebstorebase/v1/crx`，不会绕过账号、付费、地区、下架或组织策略限制。

## 方法一：Edge 浏览器扩展（推荐）

**[下载最新扩展包 `edge-crx-downloader-extension.zip`](https://github.com/NIXAIJEIX/edge-addons-downloader/releases/latest/download/edge-crx-downloader-extension.zip)**

1. 下载扩展包并解压。
2. 在 Edge 打开 `edge://extensions/`。
3. 开启“开发人员模式”。
4. 点击“加载解压缩的扩展”，选择项目里的 `edge-extension` 文件夹。
5. 将“Edge CRX 下载器”固定到工具栏并点击图标。

扩展弹窗支持：

- 识别当前打开的 Edge Add-ons 详情页；
- 手动粘贴 32 位扩展 ID 或商店链接；
- 列出本机已安装扩展，并识别 Edge 商店、Chrome 商店和本地加载来源；
- 直接创建 `.crx` 下载任务，不需要向受保护的商店页面注入代码。

权限用途：`downloads` 用于创建下载，`tabs` 只用于读取当前标签页 URL，`management` 用于读取已安装扩展的名称、ID 和更新来源。代码不会启用、停用或卸载其他扩展，也不会上传数据。

## 方法二：Python 命令行

### 环境

Python 3.9 或更高版本；Windows、macOS、Linux 均可，不需要安装依赖。

### 下载一个扩展

把商店详情页 URL 直接交给脚本：

```bash
python edge_addon_downloader.py \
  "https://microsoftedge.microsoft.com/addons/detail/扩展名称/abcdefghijklmnopabcdefghijklmnop"
```

也可以只提供详情页末尾的 32 位扩展 ID：

```bash
python edge_addon_downloader.py abcdefghijklmnopabcdefghijklmnop
```

文件默认保存到当前目录下的 `edge-addons/`，文件名格式为：

```text
<扩展ID>-<版本号>.crx
```

### 下载并解压

```bash
python edge_addon_downloader.py <扩展ID或详情页URL> --extract
```

解压后，可在 Edge 打开 `edge://extensions`，启用“开发人员模式”，选择“加载解压缩的扩展”，再选择生成的目录。正常日常使用仍建议直接通过官方商店安装，以便获得签名校验和自动更新。

### 批量下载

命令行指定多个项目：

```bash
python edge_addon_downloader.py <ID或URL1> <ID或URL2> <ID或URL3>
```

或创建一个文本文件，每行放一个 ID/URL；空行和以 `#` 开头的行会被忽略：

```bash
python edge_addon_downloader.py --batch addons.txt --extract -o downloads
```

从标准输入读取：

```bash
cat addons.txt | python edge_addon_downloader.py --batch -
```

### 常用参数

```text
-o, --output DIR       指定保存目录（默认 edge-addons）
--extract              同时解压 CRX
--overwrite            覆盖同版本文件和已有解压目录
--batch FILE           逐行读取 ID/URL；- 表示标准输入
--timeout SECONDS      网络请求超时（默认 30 秒）
--max-size MIB         单个文件大小上限（默认 512 MiB）
-h, --help             显示完整帮助
```

脚本会验证 CRX 文件头、ZIP 结构和 `manifest.json`。解压时会拒绝目录穿越路径和符号链接。

## 方法三：用户脚本（兼容用途）

`edge-addon-download.user.js` 可以在允许向 Microsoft Edge Add-ons 网站注入脚本的浏览器中添加页面按钮，例如部分 Chrome、Chromium 或 Brave 配置。

**它不能在 Microsoft Edge 自己的扩展商店页面运行。** Edge 会把官方扩展商店视为受保护页面，Tampermonkey 会显示“篡改猴没有访问此页面的权限”。这不是 `@match` 或网站权限配置问题，无法通过刷新页面解决；请在 Edge 中使用上面的浏览器扩展或 Python 工具。

## 注意事项

- 仅适用于仍在 Edge Add-ons 公开提供的扩展；已经下架或受限制的项目会下载失败。
- 商店端点提供当前版本，不提供任意历史版本选择。
- 直接打开 `.crx` 不一定能安装，具体行为由 Edge 版本和组织策略决定；需要侧载时使用 `--extract` 和“加载解压缩的扩展”。
- 下载并不等于获得再分发许可。备份、分析或分发前请确认扩展许可证和当地法规。
- 插件拥有很高的浏览器权限。不要从非官方镜像获取来历不明的 CRX。

## 运行测试

```bash
python -m unittest discover -s tests -p 'test_*.py' -v
node tests/test_extension_popup.js
```

测试使用本地构造的数据和模拟的浏览器 API，不会访问网络。
