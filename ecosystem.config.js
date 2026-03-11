module.exports = {
  apps: [{
    name: "qq-farm",
    script: "./src/index.js",
    interpreter: "node",
    instances: 1,
    autorestart: true,
    restart_delay: 3000,
    max_restarts: 10,
    log_date_format: "YYYY-MM-DD HH:mm:ss",
    error_file: "./logs/err.log",
    out_file: "./logs/out.log",
    merge_logs: true,
    env: {
      NODE_ENV: "production"
    }
  }]
};