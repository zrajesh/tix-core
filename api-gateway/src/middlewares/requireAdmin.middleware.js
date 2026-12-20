const axios = require('axios');
const { config } = require('../config');
const { ForbiddenError, ServiceUnavailableError } = require('../utils/error');
const requireAdmin = async (req, res, next) => {
     try {
          if (!config.INTERNAL_SERVICE_KEY) {
               throw new ServiceUnavailableError('Internal service authentication is not configured');
          }
          const response = await axios.get(
               `${config.SERVICES.USER_SERVICE_URL}/user/internal/${req.user.id}`,
               {
                    headers: {
                         'x-internal-service-key': config.INTERNAL_SERVICE_KEY
                    },
                    timeout: config.SERVICE_TIMEOUT_MS
               }
          );
          if (response.data?.data?.role !== 'ADMIN') {
               throw new ForbiddenError('Admin access required');
          }
          req.user.role = 'ADMIN';
          req.headers['x-internal-service-key'] = config.INTERNAL_SERVICE_KEY;
          next();
     } catch (error) {
          if (error instanceof ForbiddenError || error instanceof ServiceUnavailableError) {
               return next(error);
          }
          if (error.response?.status === 404) {
               return next(new ForbiddenError('Admin access required'));
          }
          return next(new ServiceUnavailableError('Unable to verify administrator role'));
     }
};
module.exports = { requireAdmin };
