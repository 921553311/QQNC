import dotenv from "dotenv";
dotenv.config();

// 配置项（从.env读取，不用改）
const config = {
  loopInterval: Number(process.env.LOOP_INTERVAL) || 30000,
  loopRandomRange: Number(process.env.LOOP_RANDOM_RANGE) || 5000,
  autoSteal: process.env.AUTO_STEAL === "true" || true,
  maxStealFriends: Number(process.env.MAX_STEAL_FRIENDS) || 10,
  healthCheckInterval: 10 * 60 * 1000 // 10分钟健康检查一次
};

// 防重复操作：记录最近操作过的地块/好友（避免风控）
const recentOperations = {
  harvest: new Set(), // 最近收获的地块ID
  steal: new Set()    // 最近偷过的好友+地块ID
};
// 每5分钟清理一次记录
setInterval(() => {
  recentOperations.harvest.clear();
  recentOperations.steal.clear();
  console.log(`🗑️ [${new Date().toLocaleString()}] 清理过期操作记录`);
}, 5 * 60 * 1000);

// 带重试的API请求（核心容错：网络波动自动重试）
async function requestWithRetry(client, apiName, params, retryTimes = 3, delay = 1000) {
  for (let i = 0; i < retryTimes; i++) {
    try {
      return await client.sendApiRequest(apiName, params);
    } catch (e) {
      if (i === retryTimes - 1) {
        console.error(`🚨 [${new Date().toLocaleString()}] API[${apiName}]重试${retryTimes}次失败：${e.message}`);
        throw e;
      }
      console.warn(`⚠️ [${new Date().toLocaleString()}] API[${apiName}]第${i+1}次失败，${delay}ms后重试`);
      await new Promise(resolve => setTimeout(resolve, delay));
      delay *= 1.5; // 重试间隔递增（指数退避）
    }
  }
}

// 收获自己的菜 + 种植新作物
async function farmHarvestAndPlant(client) {
  try {
    // 获取农场基本信息
    const farmData = await requestWithRetry(client, "farm_get_info", {});
    if (!farmData?.lands) return;

    // 筛选成熟且未收获过的地块
    const maturePlants = farmData.lands.filter(land => 
      land.status === "mature" && !recentOperations.harvest.has(land.id)
    );
    if (maturePlants.length > 0) {
      console.log(`🌾 [${new Date().toLocaleString()}] 收获${maturePlants.length}块地的作物`);
      // 执行收获操作
      await requestWithRetry(client, "farm_harvest", { landIds: maturePlants.map(l => l.id) });
      // 记录已收获的地块（防重复）
      maturePlants.forEach(l => recentOperations.harvest.add(l.id));

      // 收获后自动种植新作物
      await requestWithRetry(client, "farm_plant", { 
        landIds: maturePlants.map(l => l.id),
        seedId: Number(process.env.SEED_ID) || 1
      });
      console.log(`🌱 [${new Date().toLocaleString()}] 种植${maturePlants.length}块地`);
    }
  } catch (e) {
    console.error(`❌ [${new Date().toLocaleString()}] 收获/种植失败：${e.message}`);
    throw e;
  }
}

// 偷好友的菜（防风控：随机选好友、加延迟）
async function stealFriendFarm(client) {
  if (!config.autoSteal) return; // 关闭偷菜则直接返回
  try {
    // 获取好友列表
    const friendList = await requestWithRetry(client, "farm_get_friends", {});
    if (!friendList || friendList.length === 0) return;

    // 随机选N个好友（防风控，不偷所有好友）
    const randomFriends = friendList.sort(() => 0.5 - Math.random()).slice(0, config.maxStealFriends);
    let stealCount = 0;

    // 遍历好友偷菜（每个好友加随机延迟）
    for (const friend of randomFriends) {
      // 100-500ms随机延迟（模拟真人操作）
      await new Promise(resolve => setTimeout(resolve, Math.random() * 400 + 100));
      
      // 获取好友农场信息
      const friendFarm = await requestWithRetry(client, "farm_get_friend_info", { uin: friend.uin });
      if (!friendFarm?.canSteal || !friendFarm.maturePlants) continue;

      // 偷可偷的地块（防重复偷）
      for (const land of friendFarm.maturePlants) {
        const stealKey = `${friend.uin}_${land.id}`;
        if (!recentOperations.steal.has(stealKey)) {
          await requestWithRetry(client, "farm_steal", { 
            friendUin: friend.uin,
            landIds: [land.id]
          });
          recentOperations.steal.add(stealKey);
          stealCount++;
        }
      }
    }
    if (stealCount > 0) {
      console.log(`🤫 [${new Date().toLocaleString()}] 偷了${stealCount}个好友的菜`);
    }
  } catch (e) {
    console.error(`❌ [${new Date().toLocaleString()}] 偷菜失败：${e.message}`);
    throw e;
  }
}

// 健康检查（自动自愈：检测QQ是否在线、农场接口是否可用）
async function healthCheck(client) {
  let failCount = 0;
  return async function () {
    try {
      // 检查QQ是否在线
      if (!client.isOnline()) {
        console.warn(`⚠️ [${new Date().toLocaleString()}] 健康检查：QQ离线，触发重连`);
        await client.login();
        return;
      }

      // 检查农场接口是否可用
      await requestWithRetry(client, "farm_get_info", {}, 1);
      console.log(`✅ [${new Date().toLocaleString()}] 健康检查通过`);
      failCount = 0; // 重置失败次数
    } catch (e) {
      failCount++;
      console.error(`❌ [${new Date().toLocaleString()}] 健康检查失败（第${failCount}次）：${e.message}`);
      
      // 连续失败3次则重启程序（PM2会自动重新启动）
      if (failCount >= 3) {
        console.error(`💥 [${new Date().toLocaleString()}] 健康检查连续失败3次，重启程序`);
        process.exit(1);
      }
    }
  };
}

// 启动农场自动化循环
export function startFarmLoop(client) {
  // 单次执行逻辑（带异常捕获，不影响整体循环）
  async function runOnce() {
    try {
      await farmHarvestAndPlant(client); // 收自己的菜
      await stealFriendFarm(client);     // 偷好友的菜
    } catch (e) {
      console.warn(`⚠️ [${new Date().toLocaleString()}] 单次循环失败，不影响下次：${e.message}`);
    }
  }

  // 立即执行第一次
  runOnce();

  // 随机间隔循环（防风控：每次间隔不一样）
  function scheduleNextRun() {
    const base = config.loopInterval;
    const random = Math.random() * config.loopRandomRange * 2 - config.loopRandomRange;
    const nextInterval = base + random;
    
    setTimeout(async () => {
      await runOnce();
      scheduleNextRun(); // 递归调度下一次
    }, nextInterval);

    console.log(`🔄 [${new Date().toLocaleString()}] 下次循环将在${Math.round(nextInterval/1000)}秒后执行`);
  }

  // 启动循环
  scheduleNextRun();

  // 启动健康检查
  const checkHealth = healthCheck(client);
  setInterval(checkHealth, config.healthCheckInterval);

  console.log(`🚀 [${new Date().toLocaleString()}] 农场自动化已启动！基础间隔${config.loopInterval/1000}秒`);
}