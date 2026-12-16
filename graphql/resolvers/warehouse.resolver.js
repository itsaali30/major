const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const DEFAULT_RADIUS_KM = 3.1;

function normalizeRadiusKm(value, fallback = DEFAULT_RADIUS_KM) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return fallback;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('RadiusKm must be a positive number (in km)');
  }
  return Number(Math.min(500, Math.max(0.1, num)).toFixed(2));
}

function withDefaultRadius(wh) {
  if (!wh) return wh;
  return {
    ...wh,
    RadiusKm: wh.RadiusKm != null && wh.RadiusKm > 0 ? wh.RadiusKm : DEFAULT_RADIUS_KM
  };
}

async function syncShopWarehouseCache(warehouseID) {
  const targets = [
    process.env.ALIF_SHOP_URL,
    'http://alif-shop:3003',
    'http://localhost:3003'
  ].filter(Boolean);

  for (const base of targets) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1200);
      const res = await fetch(`${base}/api/admin/sync-warehouse/${warehouseID}`, {
        method: 'POST',
        signal: controller.signal
      });
      clearTimeout(timer);
      if (res.ok) return;
    } catch (_) {}
  }
}

const resolvers = {
  Query: {
    allWarehouses: async (_, __, { user }) => {
      if (!user) throw new Error('Not authenticated');
      const isAuthorized = ['superadmin', 'admin', 'manager', 'accountmanager', 'cluster', 'incharge', 'accountant', 'feltmanager', 'putter', 'picker'].includes(user.Role);
      if (!isAuthorized) throw new Error('Not authorized');
      const rows = await prisma.warehouses.findMany({
        orderBy: { WarehouseID: 'desc' }
      });
      return rows.map(withDefaultRadius);
    },
    warehouse: async (_, { WarehouseID }, { user }) => {
      if (!user) throw new Error('Not authenticated');
      const isAuthorized = ['superadmin', 'admin', 'manager'].includes(user.Role);
      if (!isAuthorized) throw new Error('Not authorized');
      const wh = await prisma.warehouses.findUnique({
        where: { WarehouseID }
      });
      return withDefaultRadius(wh);
    }
  },
  Mutation: {
    createWarehouse: async (_, args, { user }) => {
      if (!user) throw new Error('Not authenticated');
      if (user.Role !== 'superadmin' && user.Role !== 'admin') throw new Error('Not authorized - Managers cannot create warehouses');
      
      const radiusKm = normalizeRadiusKm(args.RadiusKm, DEFAULT_RADIUS_KM) ?? DEFAULT_RADIUS_KM;
      const warehouse = await prisma.warehouses.create({
        data: { ...args, RadiusKm: radiusKm }
      });

      // Every warehouse automatically gets a "Floor" store and a "FL01" shelf
      try {
        const floorStore = await prisma.stores.create({
          data: {
            WarehouseID: warehouse.WarehouseID,
            StoreName: 'Floor',
            Type: 'Floor',
            Status: 'Active',
            Address: warehouse.Address || ''
          }
        });

        await prisma.shelves.create({
          data: {
            StoreID: floorStore.StoreID,
            ShelfCode: 'FL01',
            Level: 1,
            Position: 1
          }
        });
      } catch (err) {
        console.error('Failed to auto-create Floor store and FL01 shelf:', err);
      }

      syncShopWarehouseCache(warehouse.WarehouseID).catch(() => {});
      return withDefaultRadius(warehouse);
    },
    updateWarehouse: async (_, args, { user }) => {
      if (!user) throw new Error('Not authenticated');
      const isAuthorized = ['superadmin', 'admin', 'manager', 'incharge'].includes(user.Role);
      if (!isAuthorized) throw new Error('Not authorized');

      const { WarehouseID, ...updateData } = args;
      
      // If manager, incharge, accountmanager, or cluster, they can ONLY update the Status
      if (['manager', 'incharge', 'accountmanager', 'cluster'].includes(user.Role)) {
        const statusOnly = { Status: updateData.Status };
        const updated = await prisma.warehouses.update({
          where: { WarehouseID },
          data: statusOnly
        });
        syncShopWarehouseCache(WarehouseID).catch(() => {});
        return withDefaultRadius(updated);
      }

      if (updateData.RadiusKm !== undefined) {
        updateData.RadiusKm = normalizeRadiusKm(updateData.RadiusKm, DEFAULT_RADIUS_KM);
      }

      // Remove undefined fields for admins
      Object.keys(updateData).forEach(key => {
        if (updateData[key] === undefined) delete updateData[key];
      });

      const updated = await prisma.warehouses.update({
        where: { WarehouseID },
        data: updateData
      });
      syncShopWarehouseCache(WarehouseID).catch(() => {});
      return withDefaultRadius(updated);
    },
    deleteWarehouse: async (_, { WarehouseID }, { user }) => {
      if (!user) throw new Error('Not authenticated');
      if (user.Role !== 'superadmin' && user.Role !== 'admin') throw new Error('Not authorized - Managers cannot delete warehouses');

      await prisma.warehouses.delete({
        where: { WarehouseID }
      });

      return true;
    }
  }
};

module.exports = resolvers;
