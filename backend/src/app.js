const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");
const mongoSanitize = require("express-mongo-sanitize");

const env = require("./config/env");
const routes = require("./routes");
const { apiLimiter } = require("./middleware/rateLimit.middleware");
const { notFoundHandler, errorHandler } = require("./middleware/error.middleware");
const { POLICY_REFERENCE } = require("./config/constants");

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(helmet());
app.use(cors({ origin: env.clientOrigin, credentials: true }));
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(mongoSanitize());
// Request log: private-link tokens (witness / respondent links) are masked
// so the logs can't be used to open them.
morgan.token("safe-url", (req) => String(req.originalUrl || req.url).replace(/\/(witness|respond)\/[^/?#]+/g, "/$1/[token]"));
app.use(
  morgan(
    env.isProd
      ? ':remote-addr - :remote-user [:date[clf]] ":method :safe-url HTTP/:http-version" :status :res[content-length] ":referrer" ":user-agent"'
      : ":method :safe-url :status :response-time ms - :res[content-length]"
  )
);
// Case data must never sit in a shared or browser cache.
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use("/api", apiLimiter);

app.get("/", (_req, res) => {
  res.json({ service: "HRS-UOK API", policy: POLICY_REFERENCE, status: "running" });
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use("/api", routes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
