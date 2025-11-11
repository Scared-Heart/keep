import { NextRequest, NextResponse } from "next/server";
import { createPgTokenManager } from "@/lib/pg-token-manager";

let pgTokenManager: any = null;

// GET - 获取 token 状态
export async function GET() {
  try {
    if (!pgTokenManager) {
      return NextResponse.json({
        status: "not_initialized",
        message: "PG Token Manager 尚未初始化"
      });
    }

    const status = pgTokenManager.getStatus();
    return NextResponse.json({
      status: "success",
      data: {
        hasToken: status.hasToken,
        lastRefresh: status.lastRefresh,
        managerInitialized: true
      }
    });
  } catch (error) {
    return NextResponse.json({
      status: "error",
      message: error instanceof Error ? error.message : "Unknown error"
    }, { status: 500 });
  }
}

// POST - 手动刷新 token
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body.action;

    switch (action) {
      case "refresh":
        if (!pgTokenManager) {
          // 如果没有初始化，先初始化
          pgTokenManager = createPgTokenManager();
          await pgTokenManager.initialize();
        } else {
          // 强制刷新
          await pgTokenManager.forceRefresh();
        }

        return NextResponse.json({
          status: "success",
          message: "Token 刷新成功",
          timestamp: new Date().toISOString()
        });

      case "initialize":
        if (pgTokenManager) {
          return NextResponse.json({
            status: "already_initialized",
            message: "PG Token Manager 已经初始化"
          });
        }

        pgTokenManager = createPgTokenManager();
        await pgTokenManager.initialize();

        return NextResponse.json({
          status: "success",
          message: "PG Token Manager 初始化成功",
          timestamp: new Date().toISOString()
        });

      case "stop":
        if (pgTokenManager) {
          pgTokenManager.stop();
          pgTokenManager = null;
        }

        return NextResponse.json({
          status: "success",
          message: "PG Token Manager 已停止"
        });

      default:
        return NextResponse.json({
          status: "error",
          message: "无效的操作。支持的操作: refresh, initialize, stop"
        }, { status: 400 });
    }
  } catch (error) {
    return NextResponse.json({
      status: "error",
      message: error instanceof Error ? error.message : "Unknown error"
    }, { status: 500 });
  }
}
