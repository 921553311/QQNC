import { createClient } from "oicq";
import dotenv from "dotenv";
dotenv.config();

// 创建QQ客户端（带自动重连、状态监控）
export async function createQQClient() {
  const uin = Number(process.env.QQ_UIN) || 0;
  if (!uin) {
    throw new Error("❌ 请在.env文件中填写你的QQ号（QQ_UIN）！");
  }

  // 初始化QQ客户端
  const client = createClient(uin, {
    platform: 5, // 手机协议（降低风控）
    log_level: "info",
    cache_route: false,
    reconnect: true, // 自动重连
    reconn_interval: 5000, // 重连间隔5秒
    max_reconn_times: 10 // 最大重连次数
  });

  // 监控QQ状态变化
  client.on("system.status.change", (status) => {
    console.log(`📶 [${new Date().toLocaleString()}] QQ状态：${status}`);
    if (status === "disconnected") {
      console.warn(`⚠️ [${new Date().toLocaleString()}] QQ断连，自动重连中...`);
    }
  });

  // 重连成功提示
  client.on("system.reconn.success", () => {
    console.log(`✅ [${new Date().toLocaleString()}] QQ重连成功，恢复农场功能`);
  });

  // 生成登录二维码
  client.on("system.login.qrcode", (url) => {
    console.log(`📱 [${new Date().toLocaleString()}] 请用手机QQ扫码登录：`);
    // 终端显示二维码
    require("qrcode-terminal").generate(url, { small: true });
  });

  // 登录失败处理
  client.on("system.login.error", (e) => {
    console.error(`❌ [${new Date().toLocaleString()}] 登录失败：${e.message}`);
    process.exit(1);
  });

  // 登录成功提示
  client.on("system.login.success", () => {
    console.log(`✅ [${new Date().toLocaleString()}] QQ登录成功！`);
  });

  // 执行登录
  await client.login();
  return client;
}