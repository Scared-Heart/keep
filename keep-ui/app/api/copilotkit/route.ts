import {
  CopilotRuntime,
  OpenAIAdapter,
  copilotRuntimeNextJSAppRouterEndpoint,
} from "@copilotkit/runtime";
import OpenAI, { OpenAIError } from "openai";

import { NextRequest } from "next/server";
import { createPgTokenManager } from "@/lib/pg-token-manager";

// 全局 token manager 实例
let pgTokenManager: any = null;

export const POST = async (req: NextRequest) => {
  async function initializeCopilotRuntime() {
    try {
      console.log("📋 Environment variables:");
      console.log("- OPEN_AI_BASE_URL:", process.env.OPEN_AI_BASE_URL);
      console.log("- OPEN_AI_API_KEY:", process.env.OPEN_AI_API_KEY ? "✅ Set" : "❌ Missing");
      console.log("- OPENAI_MODEL_NAME:", process.env.OPENAI_MODEL_NAME);

      // 初始化 PG Token Manager（如果还没有初始化）
      if (!pgTokenManager) {
        try {
          pgTokenManager = createPgTokenManager();
          await pgTokenManager.initialize();
          console.log("✅ PG Token Manager 初始化成功");
        } catch (error) {
          console.warn("⚠️ PG Token Manager 初始化失败，使用静态 token:", error);
          pgTokenManager = null;
        }
      }

      // 获取动态 token 或使用环境变量中的静态 token
      let apiKey = process.env.OPEN_AI_API_KEY;
      if (pgTokenManager) {
        try {
          apiKey = pgTokenManager.getToken();
          console.log("🔄 使用动态刷新的 PG token");
        } catch (error) {
          console.warn("⚠️ 获取动态 token 失败，回退到静态 token:", error);
        }
      }
            
      const openai = new OpenAI({
        baseURL: process.env.OPEN_AI_BASE_URL,
        organization: process.env.OPEN_AI_ORGANIZATION_ID,
        apiKey: apiKey,
        defaultHeaders: {
          "userid": process.env.PG_LLM_USER_ID ? process.env.PG_LLM_USER_ID : "supersonic.poc@pg.com",
          "project-name": process.env.PG_LLM_PROJECT_NAME ? process.env.PG_LLM_PROJECT_NAME : "DATA-AGENT"
        }
      });

      console.log("✅ OpenAI client created successfully");

      // 拦截并检查 CopilotKit 实际发送的参数
      const originalCreate = openai.chat.completions.create.bind(openai.chat.completions);
      (openai.chat.completions.create as any) = async function(params: any) {
        const suspiciousParams: string[] = []
        
        // 修复 messages 中的非标准 role
        if (params.messages && Array.isArray(params.messages)) {
          let hasFixedRoles = false;
          params.messages.forEach((message: any, index: number) => {
            if (message.role === 'developer') {
              console.log(`🔧 [FIX] message[${index}] 将 role "developer" 转换为 "system"`);
              message.role = 'system';
              hasFixedRoles = true;
            } else if (message.role && !['system', 'user', 'assistant', 'function', 'tool'].includes(message.role)) {
              console.log(`⚠️ [EVIDENCE] message[${index}] 发现其他非标准 role: "${message.role}"`);
              suspiciousParams.push(`非标准 role: ${message.role}`);
            }
          });
          
          if (hasFixedRoles) {
            console.log(`✅ [FIX] 已修复 developer role 为 system role`);
          }
        }
        
        if (suspiciousParams.length > 0) {
          console.log("🚨 [EVIDENCE] 可疑参数列表:", suspiciousParams);
        }
        
        // 发送修复后的参数
        try {
          return await originalCreate(params);
        } catch (error: any) {
          console.log("❌ [EVIDENCE] API 调用失败:");
          console.log("- 状态码:", error.status);
          console.log("- 错误信息:", error.message);
          throw error;
        }
      };


      const serviceAdapter = new OpenAIAdapter({
        openai,
        ...(process.env.OPENAI_MODEL_NAME
          ? { model: process.env.OPENAI_MODEL_NAME }
          : {}),
      });
      const runtime = new CopilotRuntime();
      return { runtime, serviceAdapter };
    } catch (error) {
      if (error instanceof OpenAIError) {
        console.log("Error connecting to OpenAI", error);
      } else {
        console.error("Error initializing Copilot Runtime", error);
      }
      return null;
    }
  }

  const runtimeOptions = await initializeCopilotRuntime();

  if (!runtimeOptions) {
    return new Response("Error initializing Copilot Runtime", { status: 500 });
  }
  const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
    runtime: runtimeOptions.runtime,
    serviceAdapter: runtimeOptions.serviceAdapter,
    endpoint: "/api/copilotkit",
  });

  return handleRequest(req);
};
