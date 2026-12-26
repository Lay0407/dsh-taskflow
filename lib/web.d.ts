import { type IncomingMessage, type ServerResponse } from 'node:http';
import { Config, type ResolvedConfig } from './config.js';
import { TaskFlowService } from './store.js';
/** 挂载到 DSH webServer 的同源路径前缀；远程 / 域名访问时浏览器从当前域名加载面板 */
export declare const PANEL_MOUNT = "/__taskflow";
export interface WebPanelHandlerOptions {
    /** 面板挂载前缀（如 PANEL_MOUNT）；handler 会先剥掉前缀再匹配内部路由 */
    prefix?: string;
    /** 额外的请求准入校验（独立监听时用于同源 / Host 校验；挂载到 DSH 时由宿主鉴权） */
    allowRequest?: (req: IncomingMessage) => boolean;
    /** 拒绝浏览器标记为 cross-site 的请求（同源挂载时防 CSRF） */
    rejectCrossSite?: boolean;
}
export interface WebUiOptions {
    /** 监听端口，默认 13090；传 0 由系统分配 */
    port?: number;
    /** 监听地址，默认仅 127.0.0.1 */
    host?: string;
    /** 复用与 DSH 插件相同的配置（尤其是 dataDir 与 timezone） */
    config?: Config;
}
export interface WebUiHandle {
    url: string;
    port: number;
    close: () => Promise<void>;
}
export declare function createWebPanelHandler(service: TaskFlowService, resolved: ResolvedConfig, options?: WebPanelHandlerOptions): (req: IncomingMessage, res: ServerResponse) => Promise<void>;
export declare function startWebUi(options?: WebUiOptions): Promise<WebUiHandle>;
