import { Config } from './config.js';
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
export declare function startWebUi(options?: WebUiOptions): Promise<WebUiHandle>;
