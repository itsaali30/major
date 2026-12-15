const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getVariantUom, syncShelfPoolStocks } = require('../utils/uomStock');

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';
const MGMT_ROLES = [
  'superadmin', 'admin', 'manager', 'accountmanager',
  'cluster', 'incharge', 'incharger', 'accountant',
  'feltmanager', 'fleet-manager', 'fleet-coach', 'putter', 'picker'
];

const PICKER_MGMT_ROLES = ['superadmin', 'admin', 'manager', 'incharger', 'incharge'];
const RIDER_MGMT_ROLES = ['superadmin', 'admin', 'fleet-manager', 'fleet-coach', 'feltmanager'];

function createSalesRouter(prisma) {
  const router = express.Router();

  function getAuthUser(req) {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return null;
    try {
      return jwt.verify(token, JWT_SECRET);
    } catch (e) {
      return null;
    }
  }

  function requireMgmt(req, res, next) {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    const role = String(user.Role || '').toLowerCase();
    if (!MGMT_ROLES.includes(role)) {
      return res.status(403).json({ success: false, message: 'Management access required' });
    }
    req.authUser = user;
    next();
  }

  router.use(requireMgmt);

  async function getAssignmentMode() {
    try {
      const s = await prisma.appSettings.findUnique({ where: { Key: 'order_assignment_mode' } });
      return (s?.Value || 'MANUAL').toUpperCase() === 'AUTO' ? 'AUTO' : 'MANUAL';
    } catch (e) {
      return 'MANUAL';
    }
  }

  async function ensureStaffForUser(userId, storeId = 1) {
    let staff = await prisma.staff.findFirst({ where: { UserID: Number(userId) } });
    if (!staff) {
      staff = await prisma.staff.create({
        data: {
          UserID: Number(userId),
          StoreID: Number(storeId) || 1,
          RoleID: 4,
          Status: 'ACTIVE',
          JoiningDate: new Date()
        }
      });
    }
    return staff;
  }

  async function ensureRiderForUser(userId, storeId = 1) {
    let rider = await prisma.riders.findFirst({ where: { UserID: Number(userId) } });
    if (!rider) {
      rider = await prisma.riders.create({
        data: {
          UserID: Number(userId),
          StoreID: Number(storeId) || 1,
          VehicleType: 'Two-Wheeler',
          Status: 'ACTIVE',
          Rating: 4.9,
          IsActive: true
        }
      });
    }
    return rider;
  }

  async function getStaffOptionsData() {
    const users = await prisma.users.findMany({
      orderBy: [{ IsOnline: 'desc' }, { UserID: 'asc' }]
    });
    const allStaff = await prisma.staff.findMany();
    const allRiders = await prisma.riders.findMany({ orderBy: { RiderID: 'asc' } });
    const allStores = await prisma.stores.findMany({
      include: { Warehouse: true },
      orderBy: { StoreID: 'asc' }
    });
    const activePickLists = await prisma.pickLists.findMany({
      where: { Status: { in: ['ASSIGNED', 'PICKING'] } }
    });
    const activeOrders = await prisma.orders.findMany({
      where: {
        RiderID: { not: null },
        Status: {
          in: [
            'ASSIGNED', 'ACCEPTED', 'ARRIVED_AT_STORE',
            'PICKED_UP', 'OUT_FOR_DELIVERY', 'ON_THE_WAY',
            'PICKING', 'PACKING', 'READY_FOR_PICKUP'
          ]
        }
      },
      select: { RiderID: true }
    });
    const dutyRecords = await prisma.dutyRecords.findMany({
      orderBy: { DutyID: 'desc' },
      take: 200
    });

    const userById = new Map(users.map((u) => [u.UserID, u]));
    const staffByUserId = new Map(allStaff.map((s) => [s.UserID, s]));
    const dutyByUserId = new Map();
    for (const d of dutyRecords) {
      if (!dutyByUserId.has(d.UserID)) dutyByUserId.set(d.UserID, d);
    }

    const pickLoadByStaff = {};
    for (const pl of activePickLists) {
      pickLoadByStaff[pl.StaffID] = (pickLoadByStaff[pl.StaffID] || 0) + 1;
    }

    const deliveryLoadByRider = {};
    for (const o of activeOrders) {
      if (o.RiderID) deliveryLoadByRider[o.RiderID] = (deliveryLoadByRider[o.RiderID] || 0) + 1;
    }

    const pickers = [];
    const seenPickerUsers = new Set();
    for (const u of users) {
      const r = String(u.Role || '').toLowerCase();
      if (['picker', 'packer', 'putter'].includes(r)) {
        seenPickerUsers.add(u.UserID);
        const st = staffByUserId.get(u.UserID);
        const duty = dutyByUserId.get(u.UserID);
        pickers.push({
          userId: u.UserID,
          staffId: st ? st.StaffID : null,
          name: `${u.UserNameFirst} ${u.UserNameLast || ''}`.trim(),
          role: u.Role,
          mobile: u.Mobile || '—',
          email: u.Email || '',
          storeId: st ? st.StoreID : 1,
          isActive: Boolean(u.IsActive),
          isOnline: Boolean(u.IsOnline),
          dutyStatus: duty ? duty.ApprovalStatus : 'OFF_DUTY',
          activePicksCount: st ? (pickLoadByStaff[st.StaffID] || 0) : 0
        });
      }
    }

    const riders = [];
    const seenRiderUsers = new Set();
    for (const r of allRiders) {
      seenRiderUsers.add(r.UserID);
      const u = userById.get(r.UserID);
      riders.push({
        riderId: r.RiderID,
        userId: r.UserID,
        storeId: r.StoreID,
        name: u ? `${u.UserNameFirst} ${u.UserNameLast || ''}`.trim() : `Rider #${r.RiderID}`,
        mobile: u?.Mobile || '—',
        email: u?.Email || '',
        vehicleType: r.VehicleType || 'Two-Wheeler',
        licenseNo: r.LicenseNo || '—',
        rating: r.Rating || 4.9,
        status: r.Status || 'ACTIVE',
        isActive: Boolean(r.IsActive),
        isOnline: u ? Boolean(u.IsOnline) : false,
        activeDeliveriesCount: deliveryLoadByRider[r.RiderID] || 0
      });
    }

    for (const u of users) {
      if (String(u.Role || '').toLowerCase() === 'rider' && !seenRiderUsers.has(u.UserID)) {
        riders.push({
          riderId: null,
          userId: u.UserID,
          storeId: 1,
          name: `${u.UserNameFirst} ${u.UserNameLast || ''}`.trim(),
          mobile: u.Mobile || '—',
          email: u.Email || '',
          vehicleType: 'Two-Wheeler',
          licenseNo: '—',
          rating: 4.9,
          status: u.IsActive ? 'ACTIVE' : 'INACTIVE',
          isActive: Boolean(u.IsActive),
          isOnline: Boolean(u.IsOnline),
          activeDeliveriesCount: 0
        });
      }
    }

    const stores = allStores.map((s) => ({
      storeId: s.StoreID,
      storeName: s.StoreName,
      type: s.Type,
      warehouseId: s.WarehouseID,
      warehouseName: s.Warehouse?.Name || `Warehouse #${s.WarehouseID}`,
      address: s.Address || ''
    }));

    return { pickers, riders, stores };
  }

  async function pickBestPickerAndRider(order) {
    const { pickers, riders } = await getStaffOptionsData();
    const activePickers = pickers.filter((p) => p.isActive);
    const activeRiders = riders.filter((r) => r.isActive);

    activePickers.sort((a, b) =>
      (Number(b.isOnline) - Number(a.isOnline)) ||
      (a.activePicksCount - b.activePicksCount) ||
      (a.userId - b.userId)
    );
    activeRiders.sort((a, b) =>
      (Number(b.isOnline) - Number(a.isOnline)) ||
      (a.activeDeliveriesCount - b.activeDeliveriesCount) ||
      ((a.riderId || 999999) - (b.riderId || 999999))
    );

    const bestPicker = activePickers[0] || null;
    const bestRider = activeRiders[0] || null;
    return { bestPicker, bestRider };
  }

  async function applyOrderAssignment(order, { mode, pickerUserId, riderId, riderUserId, assignPicker = true, assignRider = true, status }) {
    const storeId = order.StoreID || 1;
    let resolvedPicker = null;
    let resolvedRider = null;

    if (mode === 'AUTO') {
      const best = await pickBestPickerAndRider(order);
      if (assignPicker && best.bestPicker) {
        const st = await ensureStaffForUser(best.bestPicker.userId, storeId);
        resolvedPicker = { ...best.bestPicker, staffId: st.StaffID };
      }
      if (assignRider && best.bestRider) {
        const rRow = best.bestRider.riderId
          ? { RiderID: best.bestRider.riderId, UserID: best.bestRider.userId }
          : await ensureRiderForUser(best.bestRider.userId, storeId);
        resolvedRider = { ...best.bestRider, riderId: rRow.RiderID, userId: rRow.UserID };
      }
    } else {
      // MANUAL
      if (pickerUserId !== undefined) {
        if (pickerUserId) {
          const u = await prisma.users.findUnique({ where: { UserID: Number(pickerUserId) } });
          if (!u) throw new Error('Selected picker user not found');
          const st = await ensureStaffForUser(u.UserID, storeId);
          resolvedPicker = {
            userId: u.UserID,
            staffId: st.StaffID,
            name: `${u.UserNameFirst} ${u.UserNameLast || ''}`.trim()
          };
        } else {
          resolvedPicker = 'UNASSIGN';
        }
      }
      if (riderId !== undefined || riderUserId !== undefined) {
        if (riderId) {
          const rRow = await prisma.riders.findUnique({ where: { RiderID: Number(riderId) } });
          if (!rRow) throw new Error('Selected rider not found');
          const u = await prisma.users.findUnique({ where: { UserID: rRow.UserID } });
          resolvedRider = {
            riderId: rRow.RiderID,
            userId: rRow.UserID,
            name: u ? `${u.UserNameFirst} ${u.UserNameLast || ''}`.trim() : `Rider #${rRow.RiderID}`
          };
        } else if (riderUserId) {
          const rRow = await ensureRiderForUser(Number(riderUserId), storeId);
          const u = await prisma.users.findUnique({ where: { UserID: rRow.UserID } });
          resolvedRider = {
            riderId: rRow.RiderID,
            userId: rRow.UserID,
            name: u ? `${u.UserNameFirst} ${u.UserNameLast || ''}`.trim() : `Rider #${rRow.RiderID}`
          };
        } else {
          resolvedRider = 'UNASSIGN';
        }
      }
    }

    const updateData = {
      AssignmentMode: mode === 'AUTO' ? 'AUTO' : 'MANUAL',
      AssignedAt: new Date()
    };

    if (resolvedPicker === 'UNASSIGN') {
      updateData.PickerStaffID = null;
      updateData.PickerUserID = null;
      await prisma.pickLists.deleteMany({
        where: { OrderID: order.OrderID, Status: { in: ['ASSIGNED', 'PICKING'] } }
      });
    } else if (resolvedPicker) {
      updateData.PickerStaffID = resolvedPicker.staffId;
      updateData.PickerUserID = resolvedPicker.userId;

      let pickList = await prisma.pickLists.findFirst({ where: { OrderID: order.OrderID } });
      if (!pickList) {
        pickList = await prisma.pickLists.create({
          data: {
            OrderID: order.OrderID,
            StoreID: storeId,
            StaffID: resolvedPicker.staffId,
            Status: 'ASSIGNED',
            CreatedAt: new Date()
          }
        });
        const items = await prisma.orderItems.findMany({ where: { OrderID: order.OrderID } });
        for (const it of items) {
          const variant = await prisma.variants.findUnique({ where: { VariantID: it.VariantID } });
          await prisma.pickListItems.create({
            data: {
              PickListID: pickList.PickListID,
              VariantID: it.VariantID,
              ShelfID: variant?.ShelfID || 1,
              QtyToPick: it.Qty || 1,
              QtyPicked: 0,
              Status: 'PENDING'
            }
          });
        }
      } else {
        await prisma.pickLists.update({
          where: { PickListID: pickList.PickListID },
          data: { StaffID: resolvedPicker.staffId, Status: pickList.Status === 'COMPLETED' ? 'COMPLETED' : 'ASSIGNED' }
        });
      }
    }

    if (resolvedRider === 'UNASSIGN') {
      updateData.RiderID = null;
      updateData.RiderUserID = null;
    } else if (resolvedRider) {
      updateData.RiderID = resolvedRider.riderId;
      updateData.RiderUserID = resolvedRider.userId;
    }

    if (status) {
      updateData.Status = status;
      if (status === 'DELIVERED') updateData.DeliveredAt = new Date();
    } else if ((resolvedPicker && resolvedPicker !== 'UNASSIGN') || (resolvedRider && resolvedRider !== 'UNASSIGN')) {
      if (['PLACED', 'CONFIRMED', 'PAID'].includes(order.Status || '')) {
        updateData.Status = (resolvedPicker && resolvedPicker !== 'UNASSIGN') ? 'PICKING' : 'ASSIGNED';
      }
    }

    const updated = await prisma.orders.update({
      where: { OrderID: order.OrderID },
      data: updateData
    });

    const notes = [];
    if (resolvedPicker && resolvedPicker !== 'UNASSIGN') notes.push(`Picker: ${resolvedPicker.name}`);
    else if (resolvedPicker === 'UNASSIGN') notes.push('Picker unassigned');
    if (resolvedRider && resolvedRider !== 'UNASSIGN') notes.push(`Rider: ${resolvedRider.name}`);
    else if (resolvedRider === 'UNASSIGN') notes.push('Rider unassigned');

    if (notes.length > 0 || status) {
      await prisma.orderStatusHistory.create({
        data: {
          OrderID: order.OrderID,
          Status: updated.Status || order.Status,
          Location: `Store #${storeId}`,
          Comment: `${mode === 'AUTO' ? 'Auto' : 'Manual'} assignment${notes.length ? ' (' + notes.join(' • ') + ')' : ''}`,
          Timestamp: new Date()
        }
      });
    }

    return { updated, resolvedPicker, resolvedRider };
  }

  async function enrichOrders(orders) {
    if (!orders || orders.length === 0) return [];

    const orderIds = orders.map((o) => o.OrderID);
    const customerIds = [...new Set(orders.map((o) => o.CustomerID).filter(Boolean))];
    const addressIds = [...new Set(orders.map((o) => o.AddressID).filter(Boolean))];
    const storeIds = [...new Set(orders.map((o) => o.StoreID).filter(Boolean))];

    const [
      customers,
      addresses,
      stores,
      orderItems,
      payments,
      pickLists,
      packingLists,
      histories,
      allRiders,
      allStaff,
      allUsers,
      allShelves
    ] = await Promise.all([
      prisma.customers.findMany({ where: { CustomerID: { in: customerIds } } }),
      prisma.customerAddresses.findMany({ where: { AddressID: { in: addressIds } } }),
      prisma.stores.findMany({ where: { StoreID: { in: storeIds } }, include: { Warehouse: true } }),
      prisma.orderItems.findMany({ where: { OrderID: { in: orderIds } } }),
      prisma.payments.findMany({ where: { OrderID: { in: orderIds } }, orderBy: { PaymentID: 'desc' } }),
      prisma.pickLists.findMany({ where: { OrderID: { in: orderIds } }, orderBy: { PickListID: 'desc' } }),
      prisma.packingLists.findMany({ where: { OrderID: { in: orderIds } }, orderBy: { PackID: 'desc' } }),
      prisma.orderStatusHistory.findMany({ where: { OrderID: { in: orderIds } }, orderBy: { HistoryID: 'desc' } }),
      prisma.riders.findMany(),
      prisma.staff.findMany(),
      prisma.users.findMany(),
      prisma.shelves.findMany()
    ]);

    const variantIds = [...new Set(orderItems.map((i) => i.VariantID).filter(Boolean))];
    const variants = variantIds.length
      ? await prisma.variants.findMany({ where: { VariantID: { in: variantIds } } })
      : [];
    const productIds = [...new Set(variants.map((v) => v.ProductID).filter(Boolean))];
    const products = productIds.length
      ? await prisma.products.findMany({ where: { ProductID: { in: productIds } } })
      : [];

    const pickListIds = pickLists.map((pl) => pl.PickListID);
    const pickListItems = pickListIds.length
      ? await prisma.pickListItems.findMany({ where: { PickListID: { in: pickListIds } } })
      : [];

    const custMap = new Map(customers.map((c) => [c.CustomerID, c]));
    const addrMap = new Map(addresses.map((a) => [a.AddressID, a]));
    const storeMap = new Map(stores.map((s) => [s.StoreID, s]));
    const varMap = new Map(variants.map((v) => [v.VariantID, v]));
    const prodMap = new Map(products.map((p) => [p.ProductID, p]));
    const riderMap = new Map(allRiders.map((r) => [r.RiderID, r]));
    const staffMap = new Map(allStaff.map((s) => [s.StaffID, s]));
    const userMap = new Map(allUsers.map((u) => [u.UserID, u]));
    const shelfMap = new Map(allShelves.map((sh) => [sh.ShelfID, sh]));

    const itemsByOrder = new Map();
    for (const oi of orderItems) {
      if (!itemsByOrder.has(oi.OrderID)) itemsByOrder.set(oi.OrderID, []);
      itemsByOrder.get(oi.OrderID).push(oi);
    }

    const payByOrder = new Map();
    for (const p of payments) {
      if (!payByOrder.has(p.OrderID)) payByOrder.set(p.OrderID, p);
    }

    const pickByOrder = new Map();
    for (const pl of pickLists) {
      if (!pickByOrder.has(pl.OrderID)) pickByOrder.set(pl.OrderID, pl);
    }

    const pickItemsByPickList = new Map();
    for (const pli of pickListItems) {
      if (!pickItemsByPickList.has(pli.PickListID)) pickItemsByPickList.set(pli.PickListID, []);
      pickItemsByPickList.get(pli.PickListID).push(pli);
    }

    const packByOrder = new Map();
    for (const pk of packingLists) {
      if (!packByOrder.has(pk.OrderID)) packByOrder.set(pk.OrderID, pk);
    }

    const histByOrder = new Map();
    for (const h of histories) {
      if (!histByOrder.has(h.OrderID)) histByOrder.set(h.OrderID, []);
      histByOrder.get(h.OrderID).push(h);
    }

    return orders.map((o) => {
      const cust = custMap.get(o.CustomerID);
      const addr = addrMap.get(o.AddressID);
      const st = storeMap.get(o.StoreID);
      const oItems = (itemsByOrder.get(o.OrderID) || []).map((oi) => {
        const v = varMap.get(oi.VariantID);
        const p = v ? prodMap.get(v.ProductID) : null;
        return {
          orderItemId: oi.OrderItemID,
          variantId: oi.VariantID,
          productId: v ? v.ProductID : null,
          productName: p ? p.ProductName : `Variant #${oi.VariantID}`,
          sku: v?.SKU || `SKU-${oi.VariantID}`,
          unit: v?.Unit || 'PCS',
          imageUrl: v?.ImageURL || p?.ImageURL || '',
          qty: oi.Qty || 1,
          price: Number(oi.Price || 0),
          tax: Number(oi.Tax || 0),
          subtotal: parseFloat(oi.Subtotal || 0) || Number(oi.Price || 0) * (oi.Qty || 1),
          status: oi.Status || 'ORDERED'
        };
      });

      const pl = pickByOrder.get(o.OrderID);
      const pickerStaffId = o.PickerStaffID || pl?.StaffID || null;
      const pickerStaff = pickerStaffId ? staffMap.get(pickerStaffId) : null;
      const pickerUserId = o.PickerUserID || pickerStaff?.UserID || null;
      const pickerUser = pickerUserId ? userMap.get(pickerUserId) : null;

      const plItems = pl ? (pickItemsByPickList.get(pl.PickListID) || []).map((pli) => {
        const v = varMap.get(pli.VariantID);
        const p = v ? prodMap.get(v.ProductID) : null;
        const sh = shelfMap.get(pli.ShelfID);
        return {
          itemId: pli.ItemID,
          variantId: pli.VariantID,
          productName: p ? p.ProductName : `Variant #${pli.VariantID}`,
          shelfCode: sh?.ShelfCode || `Shelf #${pli.ShelfID}`,
          qtyToPick: pli.QtyToPick || 0,
          qtyPicked: pli.QtyPicked || 0,
          status: pli.Status || 'PENDING'
        };
      }) : [];

      const pack = packByOrder.get(o.OrderID);
      const packerStaff = pack ? staffMap.get(pack.StaffID) : null;
      const packerUser = packerStaff ? userMap.get(packerStaff.UserID) : null;

      const riderRow = o.RiderID ? riderMap.get(o.RiderID) : null;
      const riderUserId = o.RiderUserID || riderRow?.UserID || null;
      const riderUser = riderUserId ? userMap.get(riderUserId) : null;

      const latestPay = payByOrder.get(o.OrderID);
      const hist = histByOrder.get(o.OrderID) || [];

      const fullAddress = addr
        ? [addr.Label ? `[${addr.Label}]` : '', addr.AddressLine1, addr.Landmark, addr.Area, addr.City].filter(Boolean).join(', ')
        : 'Default Store Area';

      return {
        orderId: o.OrderID,
        orderNo: `ALIF-${String(o.OrderID).padStart(5, '0')}`,
        orderType: o.OrderType || 'NORMAL',
        status: o.Status || 'PLACED',
        dispatchBinId: o.DispatchBinID || null,
        deliveryCode: o.DeliveryCode || null,
        paymentStatus: o.PaymentStatus || 'PENDING',
        paymentMethod: o.PaymentMethod || 'COD',
        totalMRP: parseFloat(o.TotalMRP || 0) || Number(o.FinalAmount || 0),
        totalDiscount: Number(o.TotalDiscount || 0),
        tax: Number(o.Tax || 0),
        deliveryFee: Number(o.DeliveryFee || 0),
        finalAmount: Number(o.FinalAmount || 0),
        deliveryTimeEstimate: o.DeliveryTimeEstimate || '10 mins',
        assignmentMode: o.AssignmentMode || 'MANUAL',
        assignedAt: o.AssignedAt,
        pickerAcceptedAt: o.PickerAcceptedAt,
        binPlacedAt: o.BinPlacedAt,
        riderAcceptedAt: o.RiderAcceptedAt,
        arrivedAtCustomerAt: o.ArrivedAtCustomerAt,
        deliveredAt: o.DeliveredAt,
        notes: o.Notes || '',
        createdAt: o.CreatedAt,
        itemsCount: oItems.reduce((s, i) => s + i.qty, 0),
        items: oItems,
        customer: {
          customerId: o.CustomerID,
          name: cust?.Name || `Customer #${o.CustomerID}`,
          phone: cust?.Phone || '—',
          email: cust?.Email || '—',
          status: cust?.Status || 'Active',
          address: addr ? {
            addressId: addr.AddressID,
            label: addr.Label || 'Home',
            addressLine1: addr.AddressLine1 || '',
            landmark: addr.Landmark || '',
            area: addr.Area || '',
            city: addr.City || '',
            lat: addr.Lat,
            lng: addr.Long,
            fullText: fullAddress
          } : {
            addressId: o.AddressID || 0,
            label: 'Address',
            addressLine1: fullAddress,
            fullText: fullAddress
          }
        },
        store: {
          storeId: o.StoreID,
          storeName: st?.StoreName || `Store #${o.StoreID}`,
          storeType: st?.Type || 'Store',
          warehouseId: st?.WarehouseID || 1,
          warehouseName: st?.Warehouse?.Name || 'Chanchalguda Dark Store',
          address: st?.Address || st?.Warehouse?.Address || ''
        },
        payment: latestPay ? {
          paymentId: latestPay.PaymentID,
          transactionId: latestPay.TransactionID,
          gateway: latestPay.Gateway,
          method: latestPay.Method,
          amount: latestPay.Amount,
          status: latestPay.Status,
          errorMessage: latestPay.ErrorMessage,
          time: latestPay.Time
        } : null,
        picker: {
          assigned: Boolean(pickerUser || pickerStaff || pl),
          staffId: pickerStaffId,
          userId: pickerUserId,
          name: pickerUser
            ? `${pickerUser.UserNameFirst} ${pickerUser.UserNameLast || ''}`.trim()
            : (pickerStaffId ? `Picker Staff #${pickerStaffId}` : null),
          mobile: pickerUser?.Mobile || null,
          email: pickerUser?.Email || null,
          role: pickerUser?.Role || 'picker',
          isOnline: Boolean(pickerUser?.IsOnline),
          pickListId: pl?.PickListID || null,
          pickStatus: pl?.Status || (pickerUser ? 'ASSIGNED' : 'UNASSIGNED'),
          pickCreatedAt: pl?.CreatedAt || null,
          pickItems: plItems
        },
        packer: pack ? {
          packId: pack.PackID,
          staffId: pack.StaffID,
          userId: packerUser?.UserID || null,
          name: packerUser ? `${packerUser.UserNameFirst} ${packerUser.UserNameLast || ''}`.trim() : `Packer #${pack.StaffID}`,
          status: pack.Status,
          packedAt: pack.PackedAt
        } : null,
        rider: {
          assigned: Boolean(riderRow || riderUser),
          riderId: riderRow?.RiderID || o.RiderID || null,
          userId: riderUserId,
          name: riderUser
            ? `${riderUser.UserNameFirst} ${riderUser.UserNameLast || ''}`.trim()
            : (o.RiderID ? `Rider #${o.RiderID}` : null),
          mobile: riderUser?.Mobile || null,
          email: riderUser?.Email || null,
          vehicleType: riderRow?.VehicleType || 'Two-Wheeler',
          licenseNo: riderRow?.LicenseNo || null,
          rating: riderRow?.Rating || 4.9,
          isActive: riderRow ? Boolean(riderRow.IsActive) : Boolean(riderUser?.IsActive),
          isOnline: Boolean(riderUser?.IsOnline),
          deliveryStatus: o.Status === 'DELIVERED' ? 'DELIVERED'
            : (['PICKED_UP', 'OUT_FOR_DELIVERY', 'ON_THE_WAY'].includes(o.Status) ? 'IN_TRANSIT'
              : (riderRow || riderUser ? 'ASSIGNED' : 'UNASSIGNED'))
        },
        statusHistory: hist.map((h) => ({
          historyId: h.HistoryID,
          status: h.Status,
          location: h.Location,
          comment: h.Comment,
          timestamp: h.Timestamp
        }))
      };
    });
  }

  // ==========================================
  // 1. GET /api/admin/sales/orders
  // ==========================================
  router.get('/sales/orders', async (req, res) => {
    try {
      const { status, assignmentMode, storeId, search } = req.query;
      const where = {};
      if (status && status !== 'ALL') {
        where.Status = status;
      }
      if (storeId && storeId !== 'ALL') {
        where.StoreID = parseInt(storeId, 10);
      }

      const rawOrders = await prisma.orders.findMany({
        where,
        orderBy: { OrderID: 'desc' },
        take: 250
      });

      let enriched = await enrichOrders(rawOrders);

      if (assignmentMode && assignmentMode !== 'ALL') {
        if (assignmentMode === 'UNASSIGNED_PICKER') {
          enriched = enriched.filter((o) => !o.picker.assigned);
        } else if (assignmentMode === 'UNASSIGNED_RIDER') {
          enriched = enriched.filter((o) => !o.rider.assigned);
        } else if (assignmentMode === 'UNASSIGNED_ANY') {
          enriched = enriched.filter((o) => !o.picker.assigned || !o.rider.assigned);
        } else {
          enriched = enriched.filter((o) => (o.assignmentMode || 'MANUAL').toUpperCase() === assignmentMode.toUpperCase());
        }
      }

      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        enriched = enriched.filter((o) =>
          o.orderNo.toLowerCase().includes(q) ||
          String(o.orderId).includes(q) ||
          (o.customer.name || '').toLowerCase().includes(q) ||
          (o.customer.phone || '').toLowerCase().includes(q) ||
          (o.customer.address.fullText || '').toLowerCase().includes(q) ||
          (o.picker.name || '').toLowerCase().includes(q) ||
          (o.rider.name || '').toLowerCase().includes(q) ||
          o.items.some((it) => (it.productName || '').toLowerCase().includes(q) || (it.sku || '').toLowerCase().includes(q))
        );
      }

      // Compute summary across all orders (unfiltered by search)
      const allOrders = await prisma.orders.findMany({ orderBy: { OrderID: 'desc' }, take: 500 });
      const allPickLists = await prisma.pickLists.findMany({ select: { OrderID: true } });
      const pickedOrderSet = new Set(allPickLists.map((pl) => pl.OrderID));

      const summary = {
        total: allOrders.length,
        pendingPayment: allOrders.filter((o) => o.Status === 'PENDING_PAYMENT').length,
        placed: allOrders.filter((o) => ['PLACED', 'CONFIRMED', 'PAID'].includes(o.Status)).length,
        picking: allOrders.filter((o) => ['PICKING', 'PACKING', 'READY_FOR_PACKING', 'BIN_PLACED', 'DISPATCH_READY', 'READY_FOR_PICKUP'].includes(o.Status)).length,
        outForDelivery: allOrders.filter((o) => ['ASSIGNED', 'ACCEPTED', 'ARRIVED_AT_STORE', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'ON_THE_WAY', 'ARRIVED_AT_CUSTOMER'].includes(o.Status)).length,
        delivered: allOrders.filter((o) => o.Status === 'DELIVERED').length,
        cancelled: allOrders.filter((o) => o.Status === 'CANCELLED').length,
        unassignedPicker: allOrders.filter((o) => !o.PickerUserID && !o.PickerStaffID && !pickedOrderSet.has(o.OrderID) && o.Status !== 'CANCELLED').length,
        unassignedRider: allOrders.filter((o) => !o.RiderID && o.Status !== 'CANCELLED').length
      };

      const globalAssignmentMode = await getAssignmentMode();

      res.json({
        success: true,
        assignmentMode: globalAssignmentMode,
        summary,
        orders: enriched
      });
    } catch (err) {
      console.error('Sales orders fetch error:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ==========================================
  // 2. GET /api/admin/sales/staff-options
  // ==========================================
  router.get('/sales/staff-options', async (req, res) => {
    try {
      const data = await getStaffOptionsData();
      const assignmentMode = await getAssignmentMode();
      res.json({ success: true, assignmentMode, ...data });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ==========================================
  // 3. POST /api/admin/sales/assignment-mode
  // ==========================================
  router.post('/sales/assignment-mode', async (req, res) => {
    try {
      const mode = String(req.body.mode || 'MANUAL').toUpperCase() === 'AUTO' ? 'AUTO' : 'MANUAL';
      await prisma.appSettings.upsert({
        where: { Key: 'order_assignment_mode' },
        update: { Value: mode, UpdatedBy: req.authUser.UserID },
        create: { Key: 'order_assignment_mode', Value: mode, UpdatedBy: req.authUser.UserID }
      });

      let autoAssignedCount = 0;
      if (mode === 'AUTO' && req.body.triggerNow) {
        const candidates = await prisma.orders.findMany({
          where: {
            Status: { in: ['PLACED', 'CONFIRMED', 'PAID', 'PICKING', 'PACKING', 'READY_FOR_PICKUP', 'ASSIGNED'] },
            OR: [{ PickerUserID: null }, { RiderID: null }]
          },
          orderBy: { OrderID: 'asc' }
        });
        for (const ord of candidates) {
          const r = await applyOrderAssignment(ord, {
            mode: 'AUTO',
            assignPicker: !ord.PickerUserID && !ord.PickerStaffID,
            assignRider: !ord.RiderID
          });
          if (r.resolvedPicker || r.resolvedRider) autoAssignedCount++;
        }
      }

      res.json({
        success: true,
        assignmentMode: mode,
        autoAssignedCount,
        message: `Global assignment mode set to ${mode}${autoAssignedCount ? ` (${autoAssignedCount} orders assigned)` : ''}.`
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ==========================================
  // 4. POST /api/admin/sales/orders/auto-assign-all
  // ==========================================
  router.post('/sales/orders/auto-assign-all', async (req, res) => {
    try {
      const candidates = await prisma.orders.findMany({
        where: {
          Status: { in: ['PLACED', 'CONFIRMED', 'PAID', 'PICKING', 'PACKING', 'READY_FOR_PICKUP', 'ASSIGNED'] }
        },
        orderBy: { OrderID: 'asc' }
      });

      let assignedCount = 0;
      for (const ord of candidates) {
        const needsPicker = !ord.PickerUserID && !ord.PickerStaffID;
        const needsRider = !ord.RiderID;
        if (!needsPicker && !needsRider) continue;

        const r = await applyOrderAssignment(ord, {
          mode: 'AUTO',
          assignPicker: needsPicker,
          assignRider: needsRider
        });
        if (r.resolvedPicker || r.resolvedRider) assignedCount++;
      }

      if (assignedCount === 0) {
        const { pickers, riders } = await getStaffOptionsData();
        if (pickers.filter((p) => p.isActive).length === 0 && riders.filter((r) => r.isActive).length === 0) {
          return res.status(400).json({
            success: false,
            message: 'No active Pickers or Riders found. Use "+ Add Picker / Rider" to create staff first.'
          });
        }
      }

      res.json({
        success: true,
        assignedCount,
        message: assignedCount > 0
          ? `Auto-assigned ${assignedCount} order(s) to available Pickers & Riders.`
          : 'All active orders already have Pickers & Riders assigned.'
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ==========================================
  // 5. POST /api/admin/sales/orders/:orderId/assign
  // ==========================================
  router.post('/sales/orders/:orderId/assign', async (req, res) => {
    try {
      const orderId = parseInt(req.params.orderId, 10);
      const order = await prisma.orders.findUnique({ where: { OrderID: orderId } });
      if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

      const mode = String(req.body.mode || 'MANUAL').toUpperCase() === 'AUTO' ? 'AUTO' : 'MANUAL';
      const result = await applyOrderAssignment(order, {
        mode,
        pickerUserId: req.body.pickerUserId,
        riderId: req.body.riderId,
        riderUserId: req.body.riderUserId,
        assignPicker: req.body.assignPicker !== false,
        assignRider: req.body.assignRider !== false,
        status: req.body.status
      });

      if (mode === 'AUTO' && !result.resolvedPicker && !result.resolvedRider) {
        return res.status(400).json({
          success: false,
          message: 'No active Picker or Rider available for auto-assignment. Please add a Picker or Rider first.'
        });
      }

      const [enriched] = await enrichOrders([result.updated]);
      res.json({
        success: true,
        message: `Order #ALIF-${String(orderId).padStart(5, '0')} updated (${mode} assignment).`,
        order: enriched
      });
    } catch (err) {
      console.error('Order assign error:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ==========================================
  // 6. POST /api/admin/sales/orders/:orderId/status
  // ==========================================
  router.post('/sales/orders/:orderId/status', async (req, res) => {
    try {
      const orderId = parseInt(req.params.orderId, 10);
      const { status, comment, location } = req.body;
      if (!status) return res.status(400).json({ success: false, message: 'Status is required' });

      const order = await prisma.orders.findUnique({ where: { OrderID: orderId } });
      if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

      const updateData = { Status: status };
      if (status === 'DELIVERED') {
        updateData.DeliveredAt = new Date();
        if (order.PaymentStatus === 'PENDING' || order.PaymentStatus === 'COD_CONFIRMED') {
          updateData.PaymentStatus = 'PAID';
        }
      }

      const updated = await prisma.orders.update({
        where: { OrderID: orderId },
        data: updateData
      });

      if (['PACKING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'ON_THE_WAY', 'DELIVERED'].includes(status)) {
        await prisma.pickLists.updateMany({
          where: { OrderID: orderId, Status: { in: ['ASSIGNED', 'PICKING'] } },
          data: { Status: 'COMPLETED' }
        });
      }

      await prisma.orderStatusHistory.create({
        data: {
          OrderID: orderId,
          Status: status,
          Location: location || `Store #${order.StoreID}`,
          Comment: comment || `Status updated to ${status} by ${req.authUser.Email || 'Admin'}`,
          Timestamp: new Date()
        }
      });

      const [enriched] = await enrichOrders([updated]);
      res.json({ success: true, order: enriched });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // Helper: notify WMS or Rider service over internal Docker/localhost HTTP
  async function pingInternalService(urls, body) {
    for (const url of urls.filter(Boolean)) {
      try {
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 1000);
        const r = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        clearTimeout(t);
        if (r.ok) return true;
      } catch (e) {}
    }
    return false;
  }

  // ==========================================
  // 6A. PICKER ACTIONS (/admin/order/sales - admin/manager/incharger)
  // Options: 1) assign, 2) picking, 3) packing, 4) bin_placed, 5) cancel, 6) transfer
  // ==========================================
  router.post('/sales/orders/:orderId/picker-action', async (req, res) => {
    try {
      const role = String(req.authUser.Role || '').toLowerCase();
      if (!PICKER_MGMT_ROLES.includes(role)) {
        return res.status(403).json({ success: false, message: 'Only admin, manager, or incharger can perform picker actions.' });
      }

      const orderId = parseInt(req.params.orderId, 10);
      const { action, pickerUserId, mode = 'MANUAL', dispatchBinId, comment } = req.body;
      const order = await prisma.orders.findUnique({ where: { OrderID: orderId } });
      if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

      const storeId = order.StoreID || 1;
      const cleanAction = String(action || '').toLowerCase();
      let msg = '';

      if (cleanAction === 'assign' || cleanAction === 'transfer') {
        let targetUser = null;
        if (mode === 'AUTO' && cleanAction === 'assign') {
          const best = await pickBestPickerAndRider(order);
          if (!best.bestPicker) {
            return res.status(400).json({ success: false, message: 'No active picker available.' });
          }
          targetUser = await prisma.users.findUnique({ where: { UserID: best.bestPicker.userId } });
        } else {
          if (!pickerUserId) {
            return res.status(400).json({ success: false, message: 'Please select a picker.' });
          }
          targetUser = await prisma.users.findUnique({ where: { UserID: Number(pickerUserId) } });
        }
        if (!targetUser) return res.status(404).json({ success: false, message: 'Picker user not found.' });

        const staff = await ensureStaffForUser(targetUser.UserID, storeId);
        const pickerName = `${targetUser.UserNameFirst} ${targetUser.UserNameLast || ''}`.trim();

        let pickList = await prisma.pickLists.findFirst({ where: { OrderID: order.OrderID } });
        if (!pickList) {
          pickList = await prisma.pickLists.create({
            data: { OrderID: order.OrderID, StoreID: storeId, StaffID: staff.StaffID, Status: 'ASSIGNED', CreatedAt: new Date() }
          });
          const items = await prisma.orderItems.findMany({ where: { OrderID: order.OrderID } });
          for (const it of items) {
            const v = await prisma.variants.findUnique({ where: { VariantID: it.VariantID } });
            await prisma.pickListItems.create({
              data: {
                PickListID: pickList.PickListID,
                VariantID: it.VariantID,
                ShelfID: v?.ShelfID || 1,
                QtyToPick: it.Qty || 1,
                QtyPicked: 0,
                BinScanned: false,
                Status: 'PENDING'
              }
            });
          }
        } else {
          await prisma.pickLists.update({
            where: { PickListID: pickList.PickListID },
            data: { StaffID: staff.StaffID, Status: 'ASSIGNED' }
          });
        }

        await prisma.orders.update({
          where: { OrderID: order.OrderID },
          data: {
            PickerStaffID: staff.StaffID,
            PickerUserID: targetUser.UserID,
            AssignmentMode: mode === 'AUTO' ? 'AUTO' : 'MANUAL',
            AssignedAt: new Date(),
            Status: ['PLACED', 'CONFIRMED', 'PAID', 'PICKING'].includes(order.Status || '') ? 'PICKING' : order.Status
          }
        });

        await prisma.orderStatusHistory.create({
          data: {
            OrderID: order.OrderID,
            Status: 'PICKING',
            Location: `Store #${storeId}`,
            Comment: comment || `${cleanAction === 'transfer' ? 'Transferred' : 'Assigned'} to Picker ${pickerName}`,
            Timestamp: new Date()
          }
        });

        pingInternalService(
          [process.env.WMS_URL && `${process.env.WMS_URL}/api/picker/internal-notify`, 'http://wms:3001/api/picker/internal-notify', 'http://localhost:3001/api/picker/internal-notify'],
          { userId: targetUser.UserID, event: 'order:assigned', orderId: order.OrderID, pickListId: pickList.PickListID }
        ).catch(() => {});

        msg = `Order #ALIF-${String(orderId).padStart(5, '0')} ${cleanAction === 'transfer' ? 'transferred' : 'assigned'} to Picker ${pickerName}.`;
      } else if (cleanAction === 'picking') {
        await prisma.orders.update({ where: { OrderID: orderId }, data: { Status: 'PICKING' } });
        await prisma.pickLists.updateMany({ where: { OrderID: orderId }, data: { Status: 'PICKING' } });
        await prisma.orderStatusHistory.create({
          data: { OrderID: orderId, Status: 'PICKING', Location: `Store #${storeId}`, Comment: comment || 'Marked PICKING by admin', Timestamp: new Date() }
        });
        msg = `Order #ALIF-${String(orderId).padStart(5, '0')} set to PICKING.`;
      } else if (cleanAction === 'packing') {
        await prisma.orders.update({ where: { OrderID: orderId }, data: { Status: 'PACKING' } });
        await prisma.pickLists.updateMany({ where: { OrderID: orderId }, data: { Status: 'PICKED' } });
        await prisma.orderStatusHistory.create({
          data: { OrderID: orderId, Status: 'PACKING', Location: `Store #${storeId}`, Comment: comment || 'Marked PACKING by admin', Timestamp: new Date() }
        });
        msg = `Order #ALIF-${String(orderId).padStart(5, '0')} set to PACKING.`;
      } else if (cleanAction === 'bin_placed') {
        const binCode = (dispatchBinId || order.DispatchBinID || `DISPATCH-BIN-0${(orderId % 5) + 1}`).toUpperCase();
        const updateData = {
          Status: 'BIN_PLACED',
          DispatchBinID: binCode,
          BinPlacedAt: new Date()
        };
        // Auto-assign a free rider when order reaches BIN_PLACED if no rider assigned yet
        let assignedRiderName = null;
        if (!order.RiderID) {
          const best = await pickBestPickerAndRider(order);
          if (best.bestRider) {
            const rRow = best.bestRider.riderId
              ? { RiderID: best.bestRider.riderId, UserID: best.bestRider.userId }
              : await ensureRiderForUser(best.bestRider.userId, storeId);
            updateData.RiderID = rRow.RiderID;
            updateData.RiderUserID = rRow.UserID;
            updateData.AssignedAt = new Date();
            assignedRiderName = best.bestRider.name;
          }
        }
        await prisma.orders.update({ where: { OrderID: orderId }, data: updateData });
        await prisma.pickLists.updateMany({
          where: { OrderID: orderId },
          data: { Status: 'COMPLETED', DispatchBinCode: binCode, BinPlacedAt: new Date() }
        });
        await prisma.orderStatusHistory.create({
          data: {
            OrderID: orderId,
            Status: 'BIN_PLACED',
            Location: binCode,
            Comment: comment || `Order placed in ${binCode}${assignedRiderName ? ` & auto-assigned to Rider ${assignedRiderName}` : ''}`,
            Timestamp: new Date()
          }
        });
        if (updateData.RiderID) {
          pingInternalService(
            ['http://alif-delivery:3002/api/orders/internal-notify', 'http://localhost:3002/api/orders/internal-notify'],
            { riderId: updateData.RiderID, event: 'order:new_assigned', orderId }
          ).catch(() => {});
        }
        msg = `Order placed in ${binCode}${assignedRiderName ? ` & assigned to Rider ${assignedRiderName}` : ''}.`;
      } else if (cleanAction === 'cancel') {
        await prisma.orders.update({ where: { OrderID: orderId }, data: { Status: 'CANCELLED' } });
        await prisma.pickLists.updateMany({ where: { OrderID: orderId, Status: { in: ['ASSIGNED', 'PICKING'] } }, data: { Status: 'CANCELLED' } });
        await prisma.orderStatusHistory.create({
          data: { OrderID: orderId, Status: 'CANCELLED', Location: `Store #${storeId}`, Comment: comment || `Cancelled by ${req.authUser.Role}`, Timestamp: new Date() }
        });
        msg = `Order #ALIF-${String(orderId).padStart(5, '0')} cancelled.`;
      } else {
        return res.status(400).json({ success: false, message: 'Invalid picker action.' });
      }

      const fresh = await prisma.orders.findUnique({ where: { OrderID: orderId } });
      const [enriched] = await enrichOrders([fresh]);
      pingInternalService(
        [process.env.ALIF_SHOP_URL && `${process.env.ALIF_SHOP_URL}/api/internal/kafka-status`, 'http://alif-shop:3003/api/internal/kafka-status', 'http://localhost:3003/api/internal/kafka-status'],
        { orderId, stage: enriched?.status, dispatchBinId: enriched?.dispatchBinId, note: msg }
      ).catch(() => {});
      res.json({ success: true, message: msg, order: enriched });
    } catch (err) {
      console.error('Picker action error:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ==========================================
  // 6B. RIDER ACTIONS (/admin/order/sales/riders - admin/fleet-manager/fleet-coach)
  // Options: 1) assign, 2) forced_mark_arrived, 3) forced_delivered, 4) cancel, 5) transfer
  // ==========================================
  router.post('/sales/orders/:orderId/rider-action', async (req, res) => {
    try {
      const role = String(req.authUser.Role || '').toLowerCase();
      if (!RIDER_MGMT_ROLES.includes(role)) {
        return res.status(403).json({ success: false, message: 'Only admin, fleet-manager, or fleet-coach can perform rider actions.' });
      }

      const orderId = parseInt(req.params.orderId, 10);
      const { action, riderId, riderUserId, mode = 'MANUAL', comment } = req.body;
      const order = await prisma.orders.findUnique({ where: { OrderID: orderId } });
      if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

      const storeId = order.StoreID || 1;
      const cleanAction = String(action || '').toLowerCase();
      let msg = '';

      if (cleanAction === 'assign' || cleanAction === 'transfer') {
        let resolvedRider = null;
        if (mode === 'AUTO' && cleanAction === 'assign') {
          const best = await pickBestPickerAndRider(order);
          if (!best.bestRider) {
            return res.status(400).json({ success: false, message: 'No active rider available.' });
          }
          const rRow = best.bestRider.riderId
            ? { RiderID: best.bestRider.riderId, UserID: best.bestRider.userId }
            : await ensureRiderForUser(best.bestRider.userId, storeId);
          resolvedRider = { riderId: rRow.RiderID, userId: rRow.UserID, name: best.bestRider.name };
        } else if (riderId) {
          const rRow = await prisma.riders.findUnique({ where: { RiderID: Number(riderId) } });
          if (!rRow) return res.status(404).json({ success: false, message: 'Rider not found.' });
          const u = await prisma.users.findUnique({ where: { UserID: rRow.UserID } });
          resolvedRider = {
            riderId: rRow.RiderID,
            userId: rRow.UserID,
            name: u ? `${u.UserNameFirst} ${u.UserNameLast || ''}`.trim() : `Rider #${rRow.RiderID}`
          };
        } else if (riderUserId) {
          const rRow = await ensureRiderForUser(Number(riderUserId), storeId);
          const u = await prisma.users.findUnique({ where: { UserID: rRow.UserID } });
          resolvedRider = {
            riderId: rRow.RiderID,
            userId: rRow.UserID,
            name: u ? `${u.UserNameFirst} ${u.UserNameLast || ''}`.trim() : `Rider #${rRow.RiderID}`
          };
        } else {
          return res.status(400).json({ success: false, message: 'Please select a rider.' });
        }

        const nextStatus = ['PLACED', 'CONFIRMED', 'PAID', 'BIN_PLACED', 'READY_FOR_PICKUP', 'DISPATCH_READY', 'ASSIGNED'].includes(order.Status || '')
          ? 'ASSIGNED'
          : order.Status;

        await prisma.orders.update({
          where: { OrderID: orderId },
          data: {
            RiderID: resolvedRider.riderId,
            RiderUserID: resolvedRider.userId,
            AssignmentMode: mode === 'AUTO' ? 'AUTO' : 'MANUAL',
            AssignedAt: new Date(),
            RiderAcceptedAt: cleanAction === 'transfer' ? null : order.RiderAcceptedAt,
            Status: nextStatus
          }
        });

        await prisma.orderStatusHistory.create({
          data: {
            OrderID: orderId,
            Status: nextStatus,
            Location: order.DispatchBinID || `Store #${storeId}`,
            Comment: comment || `${cleanAction === 'transfer' ? 'Transferred' : 'Assigned'} to Rider ${resolvedRider.name}`,
            Timestamp: new Date()
          }
        });

        pingInternalService(
          ['http://alif-delivery:3002/api/orders/internal-notify', 'http://localhost:3002/api/orders/internal-notify'],
          { riderId: resolvedRider.riderId, event: 'order:new_assigned', orderId }
        ).catch(() => {});

        msg = `Order #ALIF-${String(orderId).padStart(5, '0')} ${cleanAction === 'transfer' ? 'transferred' : 'assigned'} to Rider ${resolvedRider.name}.`;
      } else if (cleanAction === 'forced_mark_arrived') {
        await prisma.orders.update({
          where: { OrderID: orderId },
          data: { Status: 'ARRIVED_AT_CUSTOMER', ArrivedAtCustomerAt: new Date() }
        });
        await prisma.orderStatusHistory.create({
          data: {
            OrderID: orderId,
            Status: 'ARRIVED_AT_CUSTOMER',
            Location: 'Customer Doorstep',
            Comment: comment || `Forced Mark Arrived by ${req.authUser.Role}`,
            Timestamp: new Date()
          }
        });
        msg = `Order #ALIF-${String(orderId).padStart(5, '0')} forced marked ARRIVED_AT_CUSTOMER.`;
      } else if (cleanAction === 'forced_delivered') {
        const updateData = { Status: 'DELIVERED', DeliveredAt: new Date() };
        if (order.PaymentStatus === 'PENDING' || order.PaymentStatus === 'COD_CONFIRMED') {
          updateData.PaymentStatus = 'PAID';
        }
        await prisma.orders.update({ where: { OrderID: orderId }, data: updateData });
        await prisma.orderStatusHistory.create({
          data: {
            OrderID: orderId,
            Status: 'DELIVERED',
            Location: 'Customer Doorstep',
            Comment: comment || `Forced Delivered by ${req.authUser.Role}`,
            Timestamp: new Date()
          }
        });
        msg = `Order #ALIF-${String(orderId).padStart(5, '0')} forced marked DELIVERED.`;
      } else if (cleanAction === 'cancel') {
        await prisma.orders.update({
          where: { OrderID: orderId },
          data: { Status: 'CANCELLED' }
        });
        await prisma.orderStatusHistory.create({
          data: {
            OrderID: orderId,
            Status: 'CANCELLED',
            Location: `Store #${storeId}`,
            Comment: comment || `Delivery cancelled by ${req.authUser.Role}`,
            Timestamp: new Date()
          }
        });
        msg = `Order #ALIF-${String(orderId).padStart(5, '0')} cancelled.`;
      } else {
        return res.status(400).json({ success: false, message: 'Invalid rider action.' });
      }

      const fresh = await prisma.orders.findUnique({ where: { OrderID: orderId } });
      const [enriched] = await enrichOrders([fresh]);
      pingInternalService(
        [process.env.ALIF_SHOP_URL && `${process.env.ALIF_SHOP_URL}/api/internal/kafka-status`, 'http://alif-shop:3003/api/internal/kafka-status', 'http://localhost:3003/api/internal/kafka-status'],
        { orderId, stage: enriched?.status, dispatchBinId: enriched?.dispatchBinId, note: msg }
      ).catch(() => {});
      res.json({ success: true, message: msg, order: enriched });
    } catch (err) {
      console.error('Rider action error:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ==========================================
  // 7. POST /api/admin/sales/staff/quick-add
  // ==========================================
  router.post('/sales/staff/quick-add', async (req, res) => {
    try {
      const {
        firstName,
        lastName = '',
        mobile,
        email,
        role = 'picker',
        password = 'password123',
        vehicleType = 'Two-Wheeler',
        licenseNo = '',
        storeId = 1
      } = req.body;

      if (!firstName || !mobile) {
        return res.status(400).json({ success: false, message: 'First name and mobile are required' });
      }

      const cleanRole = String(role).toLowerCase() === 'rider' ? 'rider' : 'picker';
      const resolvedEmail = (email && email.trim()) || `${cleanRole}.${mobile}@alifmart.local`;

      const existing = await prisma.users.findFirst({
        where: { OR: [{ Mobile: mobile }, { Email: resolvedEmail }] }
      });
      if (existing) {
        return res.status(400).json({ success: false, message: 'A user with this mobile or email already exists' });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await prisma.users.create({
        data: {
          UserNameFirst: firstName.trim(),
          UserNameLast: (lastName || '').trim(),
          Mobile: mobile.trim(),
          Email: resolvedEmail,
          Password: hashedPassword,
          Role: cleanRole,
          IsActive: true,
          IsApproved: true,
          IsOnline: true
        }
      });

      if (cleanRole === 'picker') {
        await ensureStaffForUser(user.UserID, storeId);
      } else {
        await prisma.riders.create({
          data: {
            UserID: user.UserID,
            StoreID: Number(storeId) || 1,
            VehicleType: vehicleType || 'Two-Wheeler',
            LicenseNo: licenseNo || 'TS09-ALIF-2026',
            Status: 'ACTIVE',
            Rating: 4.9,
            IsActive: true
          }
        });
      }

      const options = await getStaffOptionsData();
      res.json({
        success: true,
        message: `${cleanRole === 'rider' ? 'Rider' : 'Picker'} ${firstName} added and marked active!`,
        ...options
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ==========================================
  // 8. SALES RETURNS (/api/admin/sales-returns)
  // ==========================================
  async function enrichSalesReturns() {
    const [returns, replacements, returnItems, shelfLogs, allOrders, allRiders, allStaff, allUsers, allVariants, allProducts] = await Promise.all([
      prisma.orderReturns.findMany({ orderBy: { ReturnID: 'desc' }, take: 200 }),
      prisma.replacementRequests.findMany({ orderBy: { ReplacementID: 'desc' }, take: 200 }),
      prisma.orderReturnItems.findMany(),
      prisma.returnShelfLogs.findMany(),
      prisma.orders.findMany({ orderBy: { OrderID: 'desc' }, take: 500 }),
      prisma.riders.findMany(),
      prisma.staff.findMany(),
      prisma.users.findMany(),
      prisma.variants.findMany(),
      prisma.products.findMany()
    ]);

    const relatedOrderIds = new Set([
      ...returns.map((r) => r.OrderID),
      ...replacements.map((rp) => rp.OrderID),
      ...replacements.map((rp) => rp.ReplacementOrderID).filter(Boolean)
    ]);
    const ordersToEnrich = allOrders.filter((o) => relatedOrderIds.has(o.OrderID));
    const enrichedOrders = await enrichOrders(ordersToEnrich);
    const orderMap = new Map(enrichedOrders.map((o) => [o.orderId, o]));

    const riderMap = new Map(allRiders.map((r) => [r.RiderID, r]));
    const staffMap = new Map(allStaff.map((s) => [s.StaffID, s]));
    const userMap = new Map(allUsers.map((u) => [u.UserID, u]));
    const varMap = new Map(allVariants.map((v) => [v.VariantID, v]));
    const prodMap = new Map(allProducts.map((p) => [p.ProductID, p]));

    const retItemsByRetId = new Map();
    for (const ri of returnItems) {
      if (!retItemsByRetId.has(ri.ReturnID)) retItemsByRetId.set(ri.ReturnID, []);
      retItemsByRetId.get(ri.ReturnID).push(ri);
    }

    const logByItemId = new Map();
    for (const l of shelfLogs) {
      logByItemId.set(l.ReturnItemID, l);
    }

    function buildReturnActors(row, origOrder) {
      // Return Picker (who handles return inspection/putaway or original picker fallback)
      const pStaffId = row.PickerStaffID || null;
      const pStaff = pStaffId ? staffMap.get(pStaffId) : null;
      const pUserId = row.PickerUserID || pStaff?.UserID || null;
      const pUser = pUserId ? userMap.get(pUserId) : null;

      // Return Rider (who picks up return from customer or delivers replacement)
      const rRow = row.RiderID ? riderMap.get(row.RiderID) : null;
      const rUserId = row.RiderUserID || rRow?.UserID || null;
      const rUser = rUserId ? userMap.get(rUserId) : null;

      return {
        returnPicker: {
          assigned: Boolean(pUser || pStaff),
          staffId: pStaffId,
          userId: pUserId,
          name: pUser ? `${pUser.UserNameFirst} ${pUser.UserNameLast || ''}`.trim() : null,
          mobile: pUser?.Mobile || null,
          isOnline: Boolean(pUser?.IsOnline)
        },
        returnRider: {
          assigned: Boolean(rRow || rUser),
          riderId: rRow?.RiderID || row.RiderID || null,
          userId: rUserId,
          name: rUser ? `${rUser.UserNameFirst} ${rUser.UserNameLast || ''}`.trim() : null,
          mobile: rUser?.Mobile || null,
          vehicleType: rRow?.VehicleType || 'Two-Wheeler',
          isOnline: Boolean(rUser?.IsOnline)
        },
        orderPicker: origOrder?.picker || { assigned: false, name: null },
        orderRider: origOrder?.rider || { assigned: false, name: null }
      };
    }

    const unified = [];

    for (const r of returns) {
      const origOrder = orderMap.get(r.OrderID) || null;
      const rItems = (retItemsByRetId.get(r.ReturnID) || []).map((ri) => {
        const oi = origOrder?.items?.find((x) => x.orderItemId === ri.OrderItemID);
        const log = logByItemId.get(ri.ReturnItemID);
        return {
          returnItemId: ri.ReturnItemID,
          orderItemId: ri.OrderItemID,
          variantId: oi?.variantId || null,
          productName: oi?.productName || `OrderItem #${ri.OrderItemID}`,
          unit: oi?.unit || 'PCS',
          imageUrl: oi?.imageUrl || '',
          qty: ri.Qty || 1,
          price: Number(ri.Price || oi?.price || 0),
          reason: ri.Reason || r.Reason || '',
          shelfId: ri.ShelfID,
          shelfStatus: log?.Status || 'PENDING',
          verifiedBy: log?.VerifiedBy || null
        };
      });

      const actors = buildReturnActors(r, origOrder);

      unified.push({
        uid: `return-${r.ReturnID}`,
        source: 'return',
        returnId: r.ReturnID,
        returnNo: `RET-${String(r.ReturnID).padStart(5, '0')}`,
        orderId: r.OrderID,
        orderNo: `ALIF-${String(r.OrderID).padStart(5, '0')}`,
        customerId: r.CustomerID,
        resolutionType: r.ResolutionType || 'WALLET_REFUND',
        reason: r.Reason || 'Customer Return',
        totalRefundAmount: Number(r.TotalRefundAmount || 0),
        status: r.Status || 'PENDING',
        assignmentMode: r.AssignmentMode || 'MANUAL',
        photoProofUrl: null,
        replacementOrderId: null,
        notes: r.Notes || '',
        createdAt: r.CreatedAt,
        items: rItems.length > 0 ? rItems : (origOrder?.items || []),
        customer: origOrder?.customer || { customerId: r.CustomerID, name: `Customer #${r.CustomerID}`, phone: '—', address: { fullText: '—' } },
        order: origOrder,
        ...actors
      });
    }

    for (const rp of replacements) {
      const origOrder = orderMap.get(rp.OrderID) || null;
      const repOrder = rp.ReplacementOrderID ? orderMap.get(rp.ReplacementOrderID) : null;
      const v = varMap.get(rp.VariantID);
      const p = v ? prodMap.get(v.ProductID) : null;
      const oi = origOrder?.items?.find((x) => x.orderItemId === rp.OrderItemID);
      const actors = buildReturnActors(rp, origOrder);

      // If no returnRider set on replacement, check the replacement order's rider/picker
      if (!actors.returnPicker.assigned && repOrder?.picker?.assigned) {
        actors.returnPicker = repOrder.picker;
      }
      if (!actors.returnRider.assigned && repOrder?.rider?.assigned) {
        actors.returnRider = repOrder.rider;
      }

      unified.push({
        uid: `replacement-${rp.ReplacementID}`,
        source: 'replacement',
        returnId: rp.ReplacementID,
        returnNo: `REP-${String(rp.ReplacementID).padStart(5, '0')}`,
        orderId: rp.OrderID,
        orderNo: `ALIF-${String(rp.OrderID).padStart(5, '0')}`,
        customerId: rp.CustomerID,
        resolutionType: rp.ResolutionType,
        reason: rp.Reason,
        totalRefundAmount: Number(rp.RefundAmount || (oi ? oi.price * oi.qty : 0)),
        status: rp.Status || 'PENDING',
        assignmentMode: rp.AssignmentMode || 'MANUAL',
        photoProofUrl: rp.PhotoProofURL || null,
        replacementOrderId: rp.ReplacementOrderID || null,
        replacementOrderNo: rp.ReplacementOrderID ? `ALIF-${String(rp.ReplacementOrderID).padStart(5, '0')}` : null,
        notes: rp.AdminNotes || '',
        createdAt: rp.CreatedAt,
        items: [{
          orderItemId: rp.OrderItemID,
          variantId: rp.VariantID,
          productName: p?.ProductName || oi?.productName || `Variant #${rp.VariantID}`,
          unit: v?.Unit || oi?.unit || 'PCS',
          imageUrl: v?.ImageURL || p?.ImageURL || oi?.imageUrl || '',
          qty: oi?.qty || 1,
          price: Number(oi?.price || v?.SalePrice || 0),
          reason: rp.Reason
        }],
        customer: origOrder?.customer || { customerId: rp.CustomerID, name: `Customer #${rp.CustomerID}`, phone: '—', address: { fullText: '—' } },
        order: origOrder,
        replacementOrder: repOrder,
        ...actors
      });
    }

    unified.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return unified;
  }

  router.get('/sales-returns', async (req, res) => {
    try {
      const { status, search } = req.query;
      let returns = await enrichSalesReturns();

      const summary = {
        total: returns.length,
        pending: returns.filter((r) => ['PENDING', 'PICKUP_ASSIGNED'].includes(r.status)).length,
        dispatched: returns.filter((r) => ['APPROVED', 'DISPATCHED', 'PICKED_UP'].includes(r.status)).length,
        completed: returns.filter((r) => ['REFUNDED', 'COMPLETED', 'DELIVERED'].includes(r.status)).length,
        rejected: returns.filter((r) => r.status === 'REJECTED').length,
        totalRefundValue: Number(returns.reduce((s, r) => s + (r.totalRefundAmount || 0), 0).toFixed(2))
      };

      if (status && status !== 'ALL') {
        returns = returns.filter((r) => r.status === status);
      }

      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        returns = returns.filter((r) =>
          r.returnNo.toLowerCase().includes(q) ||
          r.orderNo.toLowerCase().includes(q) ||
          (r.customer?.name || '').toLowerCase().includes(q) ||
          (r.customer?.phone || '').toLowerCase().includes(q) ||
          (r.reason || '').toLowerCase().includes(q) ||
          (r.returnPicker?.name || '').toLowerCase().includes(q) ||
          (r.returnRider?.name || '').toLowerCase().includes(q) ||
          r.items.some((it) => (it.productName || '').toLowerCase().includes(q))
        );
      }

      const assignmentMode = await getAssignmentMode();
      res.json({ success: true, assignmentMode, summary, returns });
    } catch (err) {
      console.error('Sales returns fetch error:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // Create a new Sales Return from Admin
  router.post('/sales-returns', async (req, res) => {
    try {
      const {
        orderId,
        reason,
        resolutionType = 'WALLET_REFUND',
        items = [],
        totalRefundAmount,
        assignmentMode = 'MANUAL',
        pickerUserId,
        riderId,
        notes
      } = req.body;

      const order = await prisma.orders.findUnique({ where: { OrderID: Number(orderId) } });
      if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

      const orderItems = await prisma.orderItems.findMany({ where: { OrderID: order.OrderID } });
      const selectedItems = items.length > 0
        ? items
        : orderItems.map((oi) => ({ orderItemId: oi.OrderItemID, qty: oi.Qty || 1, price: oi.Price || 0, reason }));

      const computedRefund = totalRefundAmount !== undefined && totalRefundAmount !== null
        ? Number(totalRefundAmount)
        : selectedItems.reduce((sum, it) => {
            const oi = orderItems.find((x) => x.OrderItemID === Number(it.orderItemId));
            return sum + (Number(it.price ?? oi?.Price ?? 0) * Number(it.qty || 1));
          }, 0);

      let pStaffId = null;
      let pUserId = null;
      let rId = null;
      let rUserId = null;
      const mode = String(assignmentMode).toUpperCase() === 'AUTO' ? 'AUTO' : 'MANUAL';

      if (mode === 'AUTO') {
        const best = await pickBestPickerAndRider(order);
        if (best.bestPicker) {
          const st = await ensureStaffForUser(best.bestPicker.userId, order.StoreID);
          pStaffId = st.StaffID;
          pUserId = best.bestPicker.userId;
        }
        if (best.bestRider) {
          const rRow = best.bestRider.riderId
            ? { RiderID: best.bestRider.riderId, UserID: best.bestRider.userId }
            : await ensureRiderForUser(best.bestRider.userId, order.StoreID);
          rId = rRow.RiderID;
          rUserId = rRow.UserID;
        }
      } else {
        if (pickerUserId) {
          const st = await ensureStaffForUser(Number(pickerUserId), order.StoreID);
          pStaffId = st.StaffID;
          pUserId = Number(pickerUserId);
        }
        if (riderId) {
          const rRow = await prisma.riders.findUnique({ where: { RiderID: Number(riderId) } });
          if (rRow) {
            rId = rRow.RiderID;
            rUserId = rRow.UserID;
          }
        }
      }

      const created = await prisma.orderReturns.create({
        data: {
          OrderID: order.OrderID,
          CustomerID: order.CustomerID,
          StoreID: order.StoreID,
          Reason: reason || 'Customer Return Request',
          ResolutionType: resolutionType,
          TotalRefundAmount: Number(computedRefund.toFixed(2)),
          Status: (pUserId || rId) ? 'PICKUP_ASSIGNED' : 'PENDING',
          PickerStaffID: pStaffId,
          PickerUserID: pUserId,
          RiderID: rId,
          RiderUserID: rUserId,
          AssignmentMode: mode,
          AssignedAt: (pUserId || rId) ? new Date() : null,
          Notes: notes || ''
        }
      });

      for (const it of selectedItems) {
        const oi = orderItems.find((x) => x.OrderItemID === Number(it.orderItemId));
        if (!oi) continue;
        await prisma.orderReturnItems.create({
          data: {
            ReturnID: created.ReturnID,
            OrderItemID: oi.OrderItemID,
            Qty: Number(it.qty || oi.Qty || 1),
            Price: Number(it.price ?? oi.Price ?? 0),
            Reason: it.reason || reason || 'Customer Return',
            ShelfID: Number(it.shelfId || 1)
          }
        });
      }

      await prisma.orderStatusHistory.create({
        data: {
          OrderID: order.OrderID,
          Status: 'RETURN_INITIATED',
          Location: `Store #${order.StoreID}`,
          Comment: `Sales Return RET-${String(created.ReturnID).padStart(5, '0')} created (${reason || 'Return'})`,
          Timestamp: new Date()
        }
      });

      res.json({ success: true, returnId: created.ReturnID, message: `Sales Return RET-${String(created.ReturnID).padStart(5, '0')} created.` });
    } catch (err) {
      console.error('Create sales return error:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // Assign Picker/Rider (Auto or Manual) to a Sales Return or Replacement
  router.post('/sales-returns/:source/:id/assign', async (req, res) => {
    try {
      const { source, id } = req.params;
      const recordId = parseInt(id, 10);
      const mode = String(req.body.mode || 'MANUAL').toUpperCase() === 'AUTO' ? 'AUTO' : 'MANUAL';

      let orderId = null;
      if (source === 'return') {
        const row = await prisma.orderReturns.findUnique({ where: { ReturnID: recordId } });
        if (!row) return res.status(404).json({ success: false, message: 'Return not found' });
        orderId = row.OrderID;
      } else {
        const row = await prisma.replacementRequests.findUnique({ where: { ReplacementID: recordId } });
        if (!row) return res.status(404).json({ success: false, message: 'Replacement request not found' });
        orderId = row.OrderID;
      }

      const order = await prisma.orders.findUnique({ where: { OrderID: orderId } });
      const storeId = order?.StoreID || 1;

      const updateData = { AssignmentMode: mode };
      if (mode === 'AUTO') {
        const best = await pickBestPickerAndRider(order || { StoreID: storeId });
        if (!best.bestPicker && !best.bestRider) {
          return res.status(400).json({ success: false, message: 'No active Picker or Rider available for auto-assignment.' });
        }
        if (best.bestPicker) {
          const st = await ensureStaffForUser(best.bestPicker.userId, storeId);
          updateData.PickerStaffID = st.StaffID;
          updateData.PickerUserID = best.bestPicker.userId;
        }
        if (best.bestRider) {
          const rRow = best.bestRider.riderId
            ? { RiderID: best.bestRider.riderId, UserID: best.bestRider.userId }
            : await ensureRiderForUser(best.bestRider.userId, storeId);
          updateData.RiderID = rRow.RiderID;
          updateData.RiderUserID = rRow.UserID;
        }
      } else {
        const { pickerUserId, riderId, riderUserId } = req.body;
        if (pickerUserId !== undefined) {
          if (pickerUserId) {
            const st = await ensureStaffForUser(Number(pickerUserId), storeId);
            updateData.PickerStaffID = st.StaffID;
            updateData.PickerUserID = Number(pickerUserId);
          } else {
            updateData.PickerStaffID = null;
            updateData.PickerUserID = null;
          }
        }
        if (riderId !== undefined || riderUserId !== undefined) {
          if (riderId) {
            const rRow = await prisma.riders.findUnique({ where: { RiderID: Number(riderId) } });
            if (rRow) {
              updateData.RiderID = rRow.RiderID;
              updateData.RiderUserID = rRow.UserID;
            }
          } else if (riderUserId) {
            const rRow = await ensureRiderForUser(Number(riderUserId), storeId);
            updateData.RiderID = rRow.RiderID;
            updateData.RiderUserID = rRow.UserID;
          } else {
            updateData.RiderID = null;
            updateData.RiderUserID = null;
          }
        }
      }

      if (source === 'return') {
        await prisma.orderReturns.update({
          where: { ReturnID: recordId },
          data: {
            ...updateData,
            AssignedAt: new Date(),
            Status: req.body.status || 'PICKUP_ASSIGNED'
          }
        });
      } else {
        await prisma.replacementRequests.update({
          where: { ReplacementID: recordId },
          data: updateData
        });
      }

      res.json({ success: true, message: `Return pickup/delivery assignment updated (${mode}).` });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // Process / Update Status of Sales Return or Replacement (including optional Wallet Refund & Restock)
  router.post('/sales-returns/:source/:id/status', async (req, res) => {
    try {
      const { source, id } = req.params;
      const recordId = parseInt(id, 10);
      const { status, creditWallet = false, restockItems = false, notes } = req.body;

      if (source === 'return') {
        const ret = await prisma.orderReturns.findUnique({ where: { ReturnID: recordId } });
        if (!ret) return res.status(404).json({ success: false, message: 'Return not found' });

        await prisma.orderReturns.update({
          where: { ReturnID: recordId },
          data: {
            Status: status,
            Notes: notes !== undefined ? notes : ret.Notes
          }
        });

        if (creditWallet && (ret.TotalRefundAmount || 0) > 0 && ret.Status !== 'REFUNDED') {
          let wallet = await prisma.customerWallets.findUnique({ where: { CustomerID: ret.CustomerID } });
          if (!wallet) {
            wallet = await prisma.customerWallets.create({
              data: { CustomerID: ret.CustomerID, Balance: 0, Currency: 'INR' }
            });
          }
          const newBal = Number(((wallet.Balance || 0) + (ret.TotalRefundAmount || 0)).toFixed(2));
          await prisma.customerWallets.update({
            where: { WalletID: wallet.WalletID },
            data: { Balance: newBal }
          });
          await prisma.customerWalletLedger.create({
            data: {
              WalletID: wallet.WalletID,
              CustomerID: ret.CustomerID,
              Type: 'REFUND',
              Amount: ret.TotalRefundAmount || 0,
              BalanceAfter: newBal,
              Description: `Sales Return RET-${String(recordId).padStart(5, '0')} Refund`,
              ReferenceID: `RET-${recordId}`
            }
          });
        }

        if (restockItems) {
          const retItems = await prisma.orderReturnItems.findMany({ where: { ReturnID: recordId } });
          const storeId = ret.StoreID || 1;
          for (const ri of retItems) {
            const oi = await prisma.orderItems.findUnique({ where: { OrderItemID: ri.OrderItemID } });
            if (!oi) continue;
            const variant = await prisma.variants.findUnique({ where: { VariantID: oi.VariantID } });
            if (!variant) continue;
            const { baseUnit, conversionFactor } = getVariantUom(variant);
            const qty = ri.Qty || 1;
            await syncShelfPoolStocks(prisma, {
              productId: variant.ProductID,
              baseUnit,
              storeId,
              shelfId: ri.ShelfID || 1,
              baseOnHandDelta: qty * conversionFactor
            });
            await prisma.stockMovements.create({
              data: {
                VariantID: oi.VariantID,
                FromStoreID: 0,
                ToStoreID: storeId,
                FromShelf: 'CUSTOMER',
                ToShelf: 'RETURN_RESTOCK',
                Qty: qty,
                Type: 'RETURN',
                Status: 'COMPLETED',
                Date: new Date(),
                CreatedBy: req.authUser.UserID,
                CreatedByName: req.authUser.Email || 'Admin',
                Reason: `Sales Return RET-${String(recordId).padStart(5, '0')} restocked`
              }
            });
          }
        }

        await prisma.orderStatusHistory.create({
          data: {
            OrderID: ret.OrderID,
            Status: `RETURN_${status}`,
            Location: `Store #${ret.StoreID || 1}`,
            Comment: `Sales Return RET-${String(recordId).padStart(5, '0')} -> ${status}${creditWallet ? ' (Wallet Refunded)' : ''}${restockItems ? ' (Restocked)' : ''}`,
            Timestamp: new Date()
          }
        });
      } else {
        const rep = await prisma.replacementRequests.findUnique({ where: { ReplacementID: recordId } });
        if (!rep) return res.status(404).json({ success: false, message: 'Replacement request not found' });

        await prisma.replacementRequests.update({
          where: { ReplacementID: recordId },
          data: {
            Status: status,
            AdminNotes: notes !== undefined ? notes : rep.AdminNotes
          }
        });

        await prisma.orderStatusHistory.create({
          data: {
            OrderID: rep.OrderID,
            Status: `REPLACEMENT_${status}`,
            Location: `Warehouse #${rep.WarehouseID}`,
            Comment: `Replacement Request REP-${String(recordId).padStart(5, '0')} -> ${status}`,
            Timestamp: new Date()
          }
        });
      }

      res.json({ success: true, message: `Return status updated to ${status}.` });
    } catch (err) {
      console.error('Update sales return status error:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  return router;
}

module.exports = createSalesRouter;
