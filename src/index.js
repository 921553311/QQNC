import { createQQClient } from "./qqLogin.js";
import { startFarmLoop } from "./farmCore.js";

// 主函数（程序入口）
async function main() {
  try {
    console.log(`📢 [${new Date().toLocaleString()}] 启动QQ农场自动化程序`);
    // 创建QQ客户端（登录）
    const client = await createQQClient();
    // 启动农场自动操作（收菜/偷菜）
    startFarmLoop(client);
  } catch (e) {
    console.error(`💥 [${new Date().toLocaleString()}] 程序启动失败：${e.message}`);
    process.exit(1);
  }
}

// 运行主函数
main();