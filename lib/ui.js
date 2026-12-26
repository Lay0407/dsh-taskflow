#!/usr/bin/env node
import { startWebUi } from './web.js';
function printHelp() {
    console.log(`dsh-taskflow UI — 本地待办面板

用法:
  node lib/ui.js [选项]

选项:
  --port <端口>       监听端口，默认 13090（0 表示自动分配）
  --host <地址>       监听地址，默认 127.0.0.1
  --data-dir <目录>   数据目录，默认与 DSH 插件一致（$DSH_HOME/taskflow 或 ~/.dsh/taskflow）
  --help              显示帮助

面板与 DSH 插件共享同一份 tasks.json，浏览器操作与 Agent 对话实时互通。`);
}
async function main() {
    const argv = process.argv.slice(2);
    if (argv.includes('--help') || argv.includes('-h')) {
        printHelp();
        return;
    }
    let port = 13090;
    let host = '127.0.0.1';
    let dataDir;
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--port' && argv[i + 1])
            port = Number(argv[++i]);
        else if (arg === '--host' && argv[i + 1])
            host = argv[++i];
        else if (arg === '--data-dir' && argv[i + 1])
            dataDir = argv[++i];
        else {
            console.error(`无法识别的参数：${arg}`);
            process.exitCode = 1;
            return;
        }
    }
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        console.error('端口应为 0–65535 的整数');
        process.exitCode = 1;
        return;
    }
    const ui = await startWebUi({ port, host, config: dataDir ? { dataDir } : {} });
    console.log(`TaskFlow 面板已启动：${ui.url}`);
    console.log(`数据目录：${dataDir ?? '(与 DSH 插件一致)'}`);
    console.log('按 Ctrl+C 停止');
    let closing = false;
    const shutdown = async () => {
        if (closing)
            return;
        closing = true;
        await ui.close();
        process.exit(0);
    };
    process.on('SIGINT', () => void shutdown());
    process.on('SIGTERM', () => void shutdown());
}
main().catch((err) => {
    console.error('启动失败：', err instanceof Error ? err.message : err);
    process.exitCode = 1;
});
