const {
  listPricingService,
  getPricingHistoryService,
  createPriceService,
  changePriceService,
  lookupPriceService,
} = require("../services/pricing.services");
const { handle, actorOf } = require("./handle");

const list = handle((req) => listPricingService({ date: req.query.date }));

const lookup = handle((req) => lookupPriceService(req.query));

const history = handle((req) =>
  getPricingHistoryService(req.params.packType, req.params.packId),
);

const createPrice = handle(
  (req) =>
    createPriceService(
      req.params.packType,
      req.params.packId,
      req.body || {},
      actorOf(req),
      req.ip,
    ),
  201,
);

const changePrice = handle((req) =>
  changePriceService(
    req.params.packType,
    req.params.packId,
    req.params.priceId,
    req.body || {},
    actorOf(req),
    req.ip,
  ),
);

const deleteNotAllowed = (req, res) =>
  res.status(405).json({
    success: false,
    error: "METHOD_NOT_ALLOWED",
    message: "Prices cannot be deleted; change the price instead to keep history",
  });

module.exports = { list, lookup, history, createPrice, changePrice, deleteNotAllowed };
