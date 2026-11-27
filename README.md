# Edge Add-ons 插件文件获取工具

这个小工具从 **Microsoft Edge Add-ons 官方更新服务器**获取公开上架扩展的最新版 `.crx`。项目包含两种用法：

- `edge_addon_downloader.py`：无第三方依赖的 Python 命令行工具，支持 URL、扩展 ID、批量下载及安全解压。
- `edge-addon-download.user.js`：在扩展商店详情页右下角增加“下载 CRX”按钮的用户脚本。

> 工具只访问微软官方地址 `https://edge.microsoft.com/extensionwebstorebase/v1/crx`，不会绕过账号、付费、地区、下架或组织策略限制。

## 方法一：Python 命令行（推荐）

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

## 方法二：商店页面下载按钮

1. 在 Edge 中安装一个可信的用户脚本管理器，例如 Tampermonkey。
2. [点击这里安装用户脚本](https://raw.githubusercontent.com/NIXAIJEIX/edge-addons-downloader/main/edge-addon-download.user.js)，或新建用户脚本并粘贴 `edge-addon-download.user.js` 的完整内容。
3. 打开任意 Edge Add-ons 扩展详情页并刷新一次。
4. 点击页面右下角的“↓ 下载 CRX”。也可点击 Tampermonkey 图标，选择“下载当前扩展的 CRX”。

这个按钮只是生成并打开微软官方 CRX 地址，不访问第三方下载站。浏览器有时会把下载文件保存成没有扩展名的文件；遇到这种情况，手动补上 `.crx` 即可。

### 按钮没有出现

1. 打开 `edge://extensions/`，开启左侧的“开发人员模式”，然后重启或刷新 Edge。新版 Chromium 在未允许用户脚本运行时，Tampermonkey 可能显示“此脚本尚未执行”。
2. 在 `edge://extensions/` 打开 Tampermonkey 的“详细信息”，确认其“网站访问权限”允许 `microsoftedge.microsoft.com`，或设为“在所有网站上”。
3. 在 Tampermonkey 控制面板确认本脚本已启用且版本至少为 `1.1.0`。
4. 回到扩展详情页，按 `Ctrl+Shift+R` 强制刷新。脚本 `1.1.0` 已支持 Edge 商店的单页应用跳转。
5. 点击 Tampermonkey 图标；如果菜单中出现“下载当前扩展的 CRX”，可直接用该菜单下载，即使浮动按钮被页面样式遮挡。

## 注意事项

- 仅适用于仍在 Edge Add-ons 公开提供的扩展；已经下架或受限制的项目会下载失败。
- 商店端点提供当前版本，不提供任意历史版本选择。
- 直接打开 `.crx` 不一定能安装，具体行为由 Edge 版本和组织策略决定；需要侧载时使用 `--extract` 和“加载解压缩的扩展”。
- 下载并不等于获得再分发许可。备份、分析或分发前请确认扩展许可证和当地法规。
- 插件拥有很高的浏览器权限。不要从非官方镜像获取来历不明的 CRX。

## 运行测试

```bash
python -m unittest discover -s tests -v
```

测试使用本地构造的 CRX 数据，不会访问网络。
