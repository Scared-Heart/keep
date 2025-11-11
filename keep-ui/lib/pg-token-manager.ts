import { DefaultAzureCredential, ClientSecretCredential } from "@azure/identity";

interface PgTokenConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  scope: string;
}

class PgTokenManager {
  private static instance: PgTokenManager;
  private token: string | null = null;
  private credential: ClientSecretCredential;
  private config: PgTokenConfig;
  private refreshTimer: NodeJS.Timeout | null = null;
  
  // 10分钟刷新一次（与Java代码保持一致）
  private readonly REFRESH_INTERVAL = 10 * 60 * 1000; // 10 minutes in milliseconds

  private constructor(config: PgTokenConfig) {
    this.config = config;
    this.credential = new ClientSecretCredential(
      config.tenantId,
      config.clientId,
      config.clientSecret
    );
  }

  public static getInstance(config?: PgTokenConfig): PgTokenManager {
    if (!PgTokenManager.instance) {
      if (!config) {
        throw new Error("PgTokenManager config is required for first initialization");
      }
      PgTokenManager.instance = new PgTokenManager(config);
    }
    return PgTokenManager.instance;
  }

  public async initialize(): Promise<void> {
    console.log("🔄 [PgTokenManager] 初始化 PG Token Manager...");
    
    // 立即获取第一个token
    await this.refreshToken();
    
    // 启动定时刷新
    this.startTokenRefresh();
    
    console.log("✅ [PgTokenManager] PG Token Manager 初始化完成");
  }

  private async refreshToken(): Promise<void> {
    try {
      console.log("🔄 [PgTokenManager] 正在刷新 Azure token...");
      
      const tokenResponse = await this.credential.getToken([this.config.scope]);
      
      if (tokenResponse && tokenResponse.token) {
        this.token = tokenResponse.token;
        console.log("✅ [PgTokenManager] Azure token 刷新成功");
        console.log("📅 [PgTokenManager] Token 过期时间:", new Date(tokenResponse.expiresOnTimestamp));
      } else {
        throw new Error("Failed to get token from Azure");
      }
    } catch (error) {
      console.error("❌ [PgTokenManager] Azure token 刷新失败:", error);
      throw error;
    }
  }

  private startTokenRefresh(): void {
    // 清除现有的定时器
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
    }

    // 设置新的定时器
    this.refreshTimer = setInterval(async () => {
      try {
        await this.refreshToken();
      } catch (error) {
        console.error("❌ [PgTokenManager] 定时刷新 token 失败:", error);
      }
    }, this.REFRESH_INTERVAL);

    console.log(`⏰ [PgTokenManager] 已启动定时刷新，间隔: ${this.REFRESH_INTERVAL / 1000 / 60} 分钟`);
  }

  public getToken(): string {
    if (!this.token) {
      throw new Error("Token not available. Please ensure PgTokenManager is initialized.");
    }
    return this.token;
  }

  public async forceRefresh(): Promise<void> {
    await this.refreshToken();
  }

  public stop(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
      console.log("🛑 [PgTokenManager] 已停止定时刷新");
    }
  }

  // 获取当前token状态
  public getStatus(): { hasToken: boolean; lastRefresh?: Date } {
    return {
      hasToken: !!this.token,
      lastRefresh: this.token ? new Date() : undefined
    };
  }
}

// 默认配置（从环境变量或常量获取）
export const createPgTokenManager = (): PgTokenManager => {
  const config: PgTokenConfig = {
    tenantId: process.env.PG_LLM_TENANT_ID ? process.env.PG_LLM_TENANT_ID : "",
    clientId: process.env.PG_LLM_CLIENT_ID ? process.env.PG_LLM_CLIENT_ID : "", 
    clientSecret: process.env.PG_LLM_CLIENT_SECRET ? process.env.PG_LLM_CLIENT_SECRET : "",
    scope: process.env.PG_LLM_SCOPE ? process.env.PG_LLM_SCOPE : "https://cognitiveservices.azure.com/.default",
  };

  return PgTokenManager.getInstance(config);
};

export default PgTokenManager;
