// Admin Sales Returns & Replacements Component (/admin/sales-return)
const AdminSalesReturn = {
  template: `
    <div class="container-fluid my-4">
      <!-- Header -->
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
        <div>
          <nav aria-label="breadcrumb">
            <ol class="breadcrumb mb-1 small">
              <li class="breadcrumb-item"><router-link to="/admin">Dashboard</router-link></li>
              <li class="breadcrumb-item"><router-link to="/admin/order/sales">Sales Orders</router-link></li>
              <li class="breadcrumb-item active">Sales Returns</li>
            </ol>
          </nav>
          <h3 class="fw-bold mb-0 text-dark">
            <i class="bi bi-arrow-return-left text-danger me-2"></i> AlifShop Sales Returns &amp; Replacements
          </h3>
          <p class="text-muted small mb-0">
            Track all customer returns &amp; replacement requests &bull; Status, Customer &amp; Order details, Pickup/Delivery staff &amp; Auto/Manual assignment
          </p>
        </div>

        <div class="d-flex flex-wrap gap-2">
          <router-link to="/admin/order/sales" class="btn btn-outline-success btn-sm fw-bold">
            <i class="bi bi-bag-check me-1"></i> Sales Orders
          </router-link>
          <button class="btn btn-danger btn-sm fw-bold" @click="openCreateReturnModal">
            <i class="bi bi-plus-circle me-1"></i> Create Sales Return
          </button>
          <button class="btn btn-dark btn-sm fw-bold" @click="fetchReturns" :disabled="loading">
            <i class="bi bi-arrow-clockwise me-1"></i> Refresh
          </button>
          <router-link to="/admin" class="btn btn-outline-secondary btn-sm">
            <i class="bi bi-arrow-left"></i>
          </router-link>
        </div>
      </div>

      <!-- Alert Banner -->
      <div v-if="alertMsg" class="alert alert-dismissible fade show shadow-sm" :class="alertType === 'error' ? 'alert-danger' : 'alert-success'">
        <i class="bi me-2" :class="alertType === 'error' ? 'bi-exclamation-triangle-fill' : 'bi-check-circle-fill'"></i>
        {{ alertMsg }}
        <button type="button" class="btn-close" @click="alertMsg = ''"></button>
      </div>

      <!-- KPI Cards -->
      <div class="row g-2 mb-3">
        <div class="col-6 col-md-2">
          <div class="card border-0 shadow-sm p-2 px-3 bg-white">
            <small class="text-muted fw-bold x-small text-uppercase">Total Returns</small>
            <h4 class="fw-bold text-dark mb-0">{{ summary.total }}</h4>
          </div>
        </div>
        <div class="col-6 col-md-2">
          <div class="card border-0 shadow-sm p-2 px-3 bg-white">
            <small class="text-muted fw-bold x-small text-uppercase">Pending / Pickup</small>
            <h4 class="fw-bold text-warning mb-0">{{ summary.pending }}</h4>
          </div>
        </div>
        <div class="col-6 col-md-2">
          <div class="card border-0 shadow-sm p-2 px-3 bg-white">
            <small class="text-muted fw-bold x-small text-uppercase">Dispatched / Active</small>
            <h4 class="fw-bold text-info mb-0">{{ summary.dispatched }}</h4>
          </div>
        </div>
        <div class="col-6 col-md-2">
          <div class="card border-0 shadow-sm p-2 px-3 bg-white">
            <small class="text-muted fw-bold x-small text-uppercase">Refunded / Done</small>
            <h4 class="fw-bold text-success mb-0">{{ summary.completed }}</h4>
          </div>
        </div>
        <div class="col-6 col-md-2">
          <div class="card border-0 shadow-sm p-2 px-3 bg-white">
            <small class="text-muted fw-bold x-small text-uppercase">Rejected</small>
            <h4 class="fw-bold text-danger mb-0">{{ summary.rejected }}</h4>
          </div>
        </div>
        <div class="col-6 col-md-2">
          <div class="card border-0 shadow-sm p-2 px-3 bg-white">
            <small class="text-muted fw-bold x-small text-uppercase">Refund Value</small>
            <h4 class="fw-bold text-primary mb-0">&#8377;{{ summary.totalRefundValue }}</h4>
          </div>
        </div>
      </div>

      <!-- Search & Filter Toolbar -->
      <div class="card border-0 shadow-sm mb-3">
        <div class="card-body p-2">
          <div class="row g-2 align-items-center">
            <div class="col-md-6">
              <div class="input-group input-group-sm">
                <span class="input-group-text bg-white"><i class="bi bi-search"></i></span>
                <input v-model="search" @keyup.enter="fetchReturns" class="form-control" placeholder="Search Return #, Order #, Customer, Phone, Item, Reason, Picker or Rider...">
              </div>
            </div>
            <div class="col-md-4">
              <select v-model="filterStatus" @change="fetchReturns" class="form-select form-select-sm">
                <option value="ALL">All Return Statuses</option>
                <option value="PENDING">PENDING</option>
                <option value="PICKUP_ASSIGNED">PICKUP_ASSIGNED</option>
                <option value="APPROVED">APPROVED</option>
                <option value="PICKED_UP">PICKED_UP</option>
                <option value="DISPATCHED">DISPATCHED</option>
                <option value="REFUNDED">REFUNDED</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="DELIVERED">DELIVERED</option>
                <option value="REJECTED">REJECTED</option>
              </select>
            </div>
            <div class="col-md-2 text-end">
              <span class="badge bg-secondary-subtle text-secondary border px-2 py-2 small">
                {{ returns.length }} record(s)
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Returns Table -->
      <div class="card border-0 shadow-sm overflow-hidden">
        <div class="card-header bg-dark text-white d-flex justify-content-between align-items-center py-2">
          <span class="fw-bold small"><i class="bi bi-list-ul me-2"></i> Sales Return &amp; Replacement Requests</span>
          <span class="x-small text-white-50">Unified OrderReturns + AlifShop ReplacementRequests</span>
        </div>

        <div v-if="loading && returns.length === 0" class="text-center py-5">
          <div class="spinner-border text-danger"></div>
          <p class="small text-muted mt-2">Loading sales returns...</p>
        </div>

        <div v-else-if="returns.length === 0" class="text-center py-5 text-muted">
          <i class="bi bi-arrow-return-left fs-1 d-block mb-2"></i>
          <h6>No Sales Returns Found</h6>
          <p class="small mb-0">Create a sales return or wait for AlifShop customer return/replacement requests.</p>
        </div>

        <div v-else class="table-responsive">
          <table class="table table-hover align-middle mb-0 small">
            <thead class="table-light">
              <tr>
                <th class="ps-3">Return / Order</th>
                <th>Customer Detail</th>
                <th>Return &amp; Order Detail</th>
                <th>Status</th>
                <th>Who is Pickup (Picker)</th>
                <th>Who is Delivery (Rider)</th>
                <th class="text-end pe-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in returns" :key="r.uid">
                <!-- Return / Order -->
                <td class="ps-3">
                  <div class="fw-bold text-danger">{{ r.returnNo }}</div>
                  <div class="x-small text-primary fw-bold">Order: {{ r.orderNo }}</div>
                  <div class="x-small text-muted">{{ formatDate(r.createdAt) }}</div>
                  <span class="badge bg-light text-dark border x-small">{{ r.resolutionType }}</span>
                </td>

                <!-- Customer Detail -->
                <td style="max-width: 220px;">
                  <div class="fw-bold text-dark">{{ r.customer.name }}</div>
                  <div class="x-small text-muted"><i class="bi bi-telephone me-1"></i>{{ r.customer.phone }}</div>
                  <div class="x-small text-muted text-truncate" :title="r.customer.address ? r.customer.address.fullText : ''">
                    <i class="bi bi-geo-alt text-danger me-1"></i>{{ r.customer.address ? r.customer.address.fullText : '—' }}
                  </div>
                </td>

                <!-- Return & Order Detail -->
                <td style="max-width: 260px;">
                  <div class="fw-bold text-dark">
                    Refund: <span class="text-success">&#8377;{{ Number(r.totalRefundAmount || 0).toFixed(2) }}</span>
                    <span v-if="r.order" class="x-small text-muted ms-1">(Order: &#8377;{{ Number(r.order.finalAmount || 0).toFixed(2) }})</span>
                  </div>
                  <div class="x-small text-dark">
                    <span v-for="(it, idx) in r.items.slice(0, 2)" :key="idx">
                      {{ it.productName }} x{{ it.qty }}{{ idx < Math.min(r.items.length, 2) - 1 ? ', ' : '' }}
                    </span>
                  </div>
                  <div class="x-small text-muted text-truncate" :title="r.reason">Reason: {{ r.reason }}</div>
                </td>

                <!-- Status -->
                <td>
                  <span class="badge" :class="returnBadge(r.status)">{{ r.status }}</span>
                  <div class="mt-1">
                    <span class="badge x-small" :class="r.assignmentMode === 'AUTO' ? 'bg-success-subtle text-success border border-success' : 'bg-secondary-subtle text-secondary border'">
                      {{ r.assignmentMode }}
                    </span>
                  </div>
                  <div v-if="r.order" class="x-small text-muted mt-1">Ord: {{ r.order.status }}</div>
                </td>

                <!-- Who is Pickup (Picker) -->
                <td>
                  <div v-if="r.returnPicker && r.returnPicker.assigned">
                    <div class="fw-bold text-dark"><i class="bi bi-person-badge text-info me-1"></i>{{ r.returnPicker.name }}</div>
                    <div class="x-small text-muted">Return Picker</div>
                  </div>
                  <div v-else-if="r.orderPicker && r.orderPicker.assigned">
                    <div class="fw-semibold text-secondary">{{ r.orderPicker.name }}</div>
                    <div class="x-small text-muted">Orig. Order Picker</div>
                  </div>
                  <div v-else>
                    <span class="badge bg-warning-subtle text-warning border border-warning">Unassigned</span>
                  </div>
                </td>

                <!-- Who is Delivery (Rider) -->
                <td>
                  <div v-if="r.returnRider && r.returnRider.assigned">
                    <div class="fw-bold text-dark"><i class="bi bi-bicycle text-success me-1"></i>{{ r.returnRider.name }}</div>
                    <div class="x-small text-muted">{{ r.returnRider.vehicleType || 'Return Rider' }}</div>
                  </div>
                  <div v-else-if="r.orderRider && r.orderRider.assigned">
                    <div class="fw-semibold text-secondary">{{ r.orderRider.name }}</div>
                    <div class="x-small text-muted">Orig. Delivery Rider</div>
                  </div>
                  <div v-else>
                    <span class="badge bg-danger-subtle text-danger border border-danger">Unassigned</span>
                  </div>
                </td>

                <!-- Actions -->
                <td class="text-end pe-3 text-nowrap">
                  <button class="btn btn-outline-primary btn-xs me-1" @click="openDetail(r)" title="View Return & Order Details">
                    <i class="bi bi-eye me-1"></i>Details
                  </button>
                  <button class="btn btn-outline-success btn-xs me-1" @click="openAssignModal(r)" title="Assign Picker & Rider (Auto/Manual)">
                    <i class="bi bi-person-check me-1"></i>Assign
                  </button>
                  <button class="btn btn-warning btn-xs text-dark" @click="quickAutoAssign(r)" :disabled="busy" title="1-Click Auto Assign">
                    <i class="bi bi-lightning-charge-fill"></i>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- ==================== MODAL 1: RETURN & ORDER DETAIL ==================== -->
      <div class="modal fade" tabindex="-1" ref="detailModal">
        <div class="modal-dialog modal-xl modal-dialog-scrollable">
          <div class="modal-content" v-if="selectedReturn">
            <div class="modal-header bg-dark text-white">
              <div>
                <h5 class="modal-title fw-bold mb-0">
                  {{ selectedReturn.returnNo }} &bull; Order {{ selectedReturn.orderNo }}
                  <span class="badge ms-2" :class="returnBadge(selectedReturn.status)">{{ selectedReturn.status }}</span>
                </h5>
                <small class="text-white-50">{{ selectedReturn.resolutionType }} &bull; {{ formatDate(selectedReturn.createdAt) }}</small>
              </div>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>

            <div class="modal-body small">
              <div class="row g-3 mb-3">
                <!-- Customer -->
                <div class="col-md-4">
                  <div class="card h-100 border shadow-none">
                    <div class="card-header bg-light fw-bold"><i class="bi bi-person-circle text-primary me-1"></i> Customer Detail</div>
                    <div class="card-body">
                      <div class="fw-bold fs-6">{{ selectedReturn.customer.name }}</div>
                      <div><i class="bi bi-telephone me-1"></i> {{ selectedReturn.customer.phone }}</div>
                      <div><i class="bi bi-envelope me-1"></i> {{ selectedReturn.customer.email || '—' }}</div>
                      <hr class="my-2">
                      <div class="fw-bold">Address:</div>
                      <div>{{ selectedReturn.customer.address ? selectedReturn.customer.address.fullText : '—' }}</div>
                    </div>
                  </div>
                </div>

                <!-- Who is Pickup (Picker) -->
                <div class="col-md-4">
                  <div class="card h-100 border shadow-none">
                    <div class="card-header bg-light fw-bold d-flex justify-content-between align-items-center">
                      <span><i class="bi bi-box-seam text-info me-1"></i> Who is Pickup (Picker)</span>
                      <button class="btn btn-xs btn-outline-info" @click="openAssignModal(selectedReturn)">Assign</button>
                    </div>
                    <div class="card-body">
                      <div class="mb-2">
                        <span class="x-small text-muted d-block">Return Picker / Inspector:</span>
                        <strong v-if="selectedReturn.returnPicker && selectedReturn.returnPicker.assigned">
                          {{ selectedReturn.returnPicker.name }} ({{ selectedReturn.returnPicker.mobile || '—' }})
                        </strong>
                        <span v-else class="text-warning">Unassigned</span>
                      </div>
                      <div>
                        <span class="x-small text-muted d-block">Original Order Picker:</span>
                        <span v-if="selectedReturn.orderPicker && selectedReturn.orderPicker.assigned">
                          {{ selectedReturn.orderPicker.name }} ({{ selectedReturn.orderPicker.pickStatus }})
                        </span>
                        <span v-else class="text-muted">None</span>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Who is Delivery (Rider) -->
                <div class="col-md-4">
                  <div class="card h-100 border shadow-none">
                    <div class="card-header bg-light fw-bold d-flex justify-content-between align-items-center">
                      <span><i class="bi bi-bicycle text-success me-1"></i> Who is Delivery (Rider)</span>
                      <button class="btn btn-xs btn-outline-success" @click="openAssignModal(selectedReturn)">Assign</button>
                    </div>
                    <div class="card-body">
                      <div class="mb-2">
                        <span class="x-small text-muted d-block">Return Pickup / Replacement Rider:</span>
                        <strong v-if="selectedReturn.returnRider && selectedReturn.returnRider.assigned">
                          {{ selectedReturn.returnRider.name }} ({{ selectedReturn.returnRider.mobile || '—' }})
                        </strong>
                        <span v-else class="text-danger">Unassigned</span>
                      </div>
                      <div>
                        <span class="x-small text-muted d-block">Original Delivery Rider:</span>
                        <span v-if="selectedReturn.orderRider && selectedReturn.orderRider.assigned">
                          {{ selectedReturn.orderRider.name }} ({{ selectedReturn.orderRider.vehicleType }})
                        </span>
                        <span v-else class="text-muted">None</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Returned Items & Photo Proof -->
              <div class="row g-3 mb-3">
                <div :class="selectedReturn.photoProofUrl ? 'col-md-8' : 'col-md-12'">
                  <div class="card border shadow-none h-100">
                    <div class="card-header bg-light fw-bold d-flex justify-content-between">
                      <span><i class="bi bi-box2-heart me-1"></i> Returned Items</span>
                      <span class="text-success fw-bold">Refund Amount: &#8377;{{ Number(selectedReturn.totalRefundAmount || 0).toFixed(2) }}</span>
                    </div>
                    <div class="table-responsive">
                      <table class="table table-sm mb-0">
                        <thead class="table-light">
                          <tr>
                            <th class="ps-3">Item</th>
                            <th>Unit</th>
                            <th class="text-center">Qty</th>
                            <th class="text-end">Price</th>
                            <th>Reason</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr v-for="(it, idx) in selectedReturn.items" :key="idx">
                            <td class="ps-3 fw-bold">{{ it.productName }}</td>
                            <td>{{ it.unit }}</td>
                            <td class="text-center">{{ it.qty }}</td>
                            <td class="text-end">&#8377;{{ Number(it.price || 0).toFixed(2) }}</td>
                            <td>{{ it.reason }}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                <div class="col-md-4" v-if="selectedReturn.photoProofUrl">
                  <div class="card border shadow-none h-100">
                    <div class="card-header bg-light fw-bold"><i class="bi bi-camera me-1"></i> Customer Photo Proof</div>
                    <div class="card-body text-center">
                      <img :src="selectedReturn.photoProofUrl" class="img-fluid rounded border" style="max-height: 180px; object-fit: contain;">
                    </div>
                  </div>
                </div>
              </div>

              <!-- Original Order Detail -->
              <div class="card border shadow-none mb-3" v-if="selectedReturn.order">
                <div class="card-header bg-light fw-bold d-flex justify-content-between">
                  <span><i class="bi bi-receipt me-1"></i> Original Order Detail ({{ selectedReturn.order.orderNo }})</span>
                  <span>Status: <span class="badge bg-primary">{{ selectedReturn.order.status }}</span> &bull; Payment: {{ selectedReturn.order.paymentMethod }} ({{ selectedReturn.order.paymentStatus }}) &bull; Total: &#8377;{{ Number(selectedReturn.order.finalAmount || 0).toFixed(2) }}</span>
                </div>
                <div class="card-body py-2">
                  <div class="d-flex flex-wrap gap-3">
                    <span v-for="oi in selectedReturn.order.items" :key="oi.orderItemId" class="badge bg-light text-dark border p-2">
                      {{ oi.productName }} ({{ oi.unit }}) &times; {{ oi.qty }} = &#8377;{{ oi.subtotal.toFixed(2) }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Process / Update Status -->
              <div class="card border shadow-none">
                <div class="card-header bg-light fw-bold"><i class="bi bi-sliders me-1"></i> Process Return / Update Status</div>
                <div class="card-body">
                  <div class="row g-2 align-items-end">
                    <div class="col-md-3">
                      <label class="form-label x-small fw-bold">New Status</label>
                      <select v-model="processForm.status" class="form-select form-select-sm">
                        <option value="PENDING">PENDING</option>
                        <option value="APPROVED">APPROVED</option>
                        <option value="PICKUP_ASSIGNED">PICKUP_ASSIGNED</option>
                        <option value="PICKED_UP">PICKED_UP</option>
                        <option value="DISPATCHED">DISPATCHED</option>
                        <option value="REFUNDED">REFUNDED</option>
                        <option value="COMPLETED">COMPLETED</option>
                        <option value="DELIVERED">DELIVERED</option>
                        <option value="REJECTED">REJECTED</option>
                      </select>
                    </div>
                    <div class="col-md-4">
                      <label class="form-label x-small fw-bold">Admin Notes</label>
                      <input v-model="processForm.notes" class="form-control form-control-sm" placeholder="Inspection / refund notes">
                    </div>
                    <div class="col-md-3" v-if="selectedReturn.source === 'return'">
                      <div class="form-check">
                        <input class="form-check-input" type="checkbox" id="chkRefundWallet" v-model="processForm.creditWallet">
                        <label class="form-check-label x-small" for="chkRefundWallet">Credit Customer Wallet</label>
                      </div>
                      <div class="form-check">
                        <input class="form-check-input" type="checkbox" id="chkRestock" v-model="processForm.restockItems">
                        <label class="form-check-label x-small" for="chkRestock">Restock Items to Store</label>
                      </div>
                    </div>
                    <div class="col-md-2">
                      <button class="btn btn-danger btn-sm w-100 fw-bold" @click="updateReturnStatus" :disabled="busy">
                        Save Status
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="modal-footer">
              <button type="button" class="btn btn-success btn-sm" @click="openAssignModal(selectedReturn)">
                <i class="bi bi-person-check me-1"></i> Assign Picker &amp; Rider
              </button>
              <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ==================== MODAL 2: ASSIGN RETURN PICKER & RIDER ==================== -->
      <div class="modal fade" tabindex="-1" ref="assignModal">
        <div class="modal-dialog">
          <div class="modal-content" v-if="assignTarget">
            <div class="modal-header bg-success text-white">
              <h5 class="modal-title fw-bold">Assign Pickup &amp; Delivery ({{ assignTarget.returnNo }})</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body small">
              <div class="mb-3">
                <label class="form-label fw-bold">Assignment Option</label>
                <div class="btn-group w-100">
                  <button type="button" class="btn fw-bold"
                    :class="assignForm.mode === 'AUTO' ? 'btn-success' : 'btn-outline-success'"
                    @click="assignForm.mode = 'AUTO'">
                    <i class="bi bi-lightning-charge-fill me-1"></i> Auto Assign
                  </button>
                  <button type="button" class="btn fw-bold"
                    :class="assignForm.mode === 'MANUAL' ? 'btn-primary' : 'btn-outline-primary'"
                    @click="assignForm.mode = 'MANUAL'">
                    <i class="bi bi-hand-index-thumb me-1"></i> Manual Assign
                  </button>
                </div>
              </div>

              <div v-if="assignForm.mode === 'AUTO'" class="alert alert-success">
                System automatically assigns the best active Picker (return inspection/putaway) and Rider (return pickup/replacement delivery).
              </div>

              <div v-else>
                <div class="mb-3">
                  <label class="form-label fw-bold">Who is Pickup (Return Picker)</label>
                  <select v-model="assignForm.pickerUserId" class="form-select form-select-sm">
                    <option :value="null">-- Unassigned --</option>
                    <option v-for="p in pickers" :key="p.userId" :value="p.userId">
                      {{ p.name }} ({{ p.role }}) {{ p.isOnline ? '[Online]' : '[Offline]' }}
                    </option>
                  </select>
                </div>
                <div class="mb-3">
                  <label class="form-label fw-bold">Who is Delivery (Return Rider)</label>
                  <select v-model="assignForm.riderUserId" class="form-select form-select-sm">
                    <option :value="null">-- Unassigned --</option>
                    <option v-for="r in riders" :key="r.userId" :value="r.userId">
                      {{ r.name }} ({{ r.vehicleType }}) {{ r.isOnline ? '[Online]' : '[Offline]' }}
                    </option>
                  </select>
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancel</button>
              <button type="button" class="btn btn-success btn-sm fw-bold" @click="submitAssignment" :disabled="busy">Confirm Assignment</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ==================== MODAL 3: CREATE SALES RETURN ==================== -->
      <div class="modal fade" tabindex="-1" ref="createModal">
        <div class="modal-dialog modal-lg">
          <div class="modal-content">
            <div class="modal-header bg-danger text-white">
              <h5 class="modal-title fw-bold"><i class="bi bi-arrow-return-left me-2"></i>Create Sales Return</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body small">
              <div class="row g-2 mb-3">
                <div class="col-md-6">
                  <label class="form-label fw-bold">Select Sales Order *</label>
                  <select v-model="createForm.orderId" @change="onSelectCreateOrder" class="form-select form-select-sm">
                    <option :value="null">-- Choose Order --</option>
                    <option v-for="o in availableOrders" :key="o.orderId" :value="o.orderId">
                      {{ o.orderNo }} - {{ o.customer.name }} (&#8377;{{ o.finalAmount }}) [{{ o.status }}]
                    </option>
                  </select>
                </div>
                <div class="col-md-6">
                  <label class="form-label fw-bold">Resolution Type</label>
                  <select v-model="createForm.resolutionType" class="form-select form-select-sm">
                    <option value="WALLET_REFUND">Wallet Refund</option>
                    <option value="INSTANT_REPLACEMENT">Instant Replacement</option>
                    <option value="BANK_REFUND">Original Payment Refund</option>
                  </select>
                </div>
              </div>

              <div v-if="createOrderObj" class="mb-3">
                <label class="form-label fw-bold">Select Items to Return</label>
                <div class="border rounded p-2 bg-light">
                  <div v-for="it in createForm.items" :key="it.orderItemId" class="d-flex justify-content-between align-items-center py-1 border-bottom">
                    <div class="form-check">
                      <input class="form-check-input" type="checkbox" v-model="it.selected" :id="'retit-' + it.orderItemId">
                      <label class="form-check-label fw-semibold" :for="'retit-' + it.orderItemId">
                        {{ it.productName }} ({{ it.unit }}) &bull; &#8377;{{ it.price }} (Ordered: {{ it.maxQty }})
                      </label>
                    </div>
                    <input type="number" v-model.number="it.qty" min="1" :max="it.maxQty" class="form-control form-control-sm" style="width: 75px;" :disabled="!it.selected">
                  </div>
                </div>
              </div>

              <div class="row g-2 mb-3">
                <div class="col-md-8">
                  <label class="form-label fw-bold">Return Reason</label>
                  <input v-model="createForm.reason" class="form-control form-control-sm" placeholder="Damaged packaging / Expired / Wrong item">
                </div>
                <div class="col-md-4">
                  <label class="form-label fw-bold">Assignment Mode</label>
                  <select v-model="createForm.assignmentMode" class="form-select form-select-sm">
                    <option value="AUTO">AUTO (Best Picker &amp; Rider)</option>
                    <option value="MANUAL">MANUAL</option>
                  </select>
                </div>
              </div>

              <div class="row g-2" v-if="createForm.assignmentMode === 'MANUAL'">
                <div class="col-md-6">
                  <label class="form-label fw-bold">Assign Pickup Picker</label>
                  <select v-model="createForm.pickerUserId" class="form-select form-select-sm">
                    <option :value="null">-- Optional --</option>
                    <option v-for="p in pickers" :key="p.userId" :value="p.userId">{{ p.name }}</option>
                  </select>
                </div>
                <div class="col-md-6">
                  <label class="form-label fw-bold">Assign Return Rider</label>
                  <select v-model="createForm.riderId" class="form-select form-select-sm">
                    <option :value="null">-- Optional --</option>
                    <option v-for="r in riders" :key="r.riderId || r.userId" :value="r.riderId">{{ r.name }} ({{ r.vehicleType }})</option>
                  </select>
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancel</button>
              <button type="button" class="btn btn-danger btn-sm fw-bold" @click="submitCreateReturn" :disabled="busy || !createForm.orderId">
                Create Sales Return
              </button>
            </div>
          </div>
        </div>
      </div>

    </div>
  `,

  data() {
    return {
      loading: true,
      busy: false,
      alertMsg: '',
      alertType: 'success',
      returns: [],
      availableOrders: [],
      pickers: [],
      riders: [],
      summary: { total: 0, pending: 0, dispatched: 0, completed: 0, rejected: 0, totalRefundValue: 0 },
      search: '',
      filterStatus: 'ALL',
      selectedReturn: null,
      assignTarget: null,
      assignForm: { mode: 'MANUAL', pickerUserId: null, riderUserId: null },
      processForm: { status: 'APPROVED', notes: '', creditWallet: false, restockItems: false },
      createForm: {
        orderId: null,
        resolutionType: 'WALLET_REFUND',
        reason: 'Damaged or quality issue',
        assignmentMode: 'AUTO',
        pickerUserId: null,
        riderId: null,
        items: []
      },
      detailModalInstance: null,
      assignModalInstance: null,
      createModalInstance: null
    };
  },

  computed: {
    createOrderObj() {
      return this.availableOrders.find((o) => o.orderId === this.createForm.orderId) || null;
    }
  },

  mounted() {
    if (this.$refs.detailModal) this.detailModalInstance = new bootstrap.Modal(this.$refs.detailModal);
    if (this.$refs.assignModal) this.assignModalInstance = new bootstrap.Modal(this.$refs.assignModal);
    if (this.$refs.createModal) this.createModalInstance = new bootstrap.Modal(this.$refs.createModal);

    this.fetchStaffOptions();
    this.fetchReturns();
    this.fetchOrdersForCreate().then(() => {
      const qOrderId = parseInt(this.$route?.query?.orderId, 10);
      if (qOrderId) {
        this.createForm.orderId = qOrderId;
        this.onSelectCreateOrder();
        if (this.createModalInstance) this.createModalInstance.show();
      }
    });
  },

  methods: {
    authHeaders() {
      const token = localStorage.getItem('token');
      return { Authorization: `Bearer ${token}` };
    },

    notify(msg, type = 'success') {
      this.alertMsg = msg;
      this.alertType = type;
    },

    async fetchStaffOptions() {
      try {
        const res = await axios.get('/api/admin/sales/staff-options', { headers: this.authHeaders() });
        if (res.data.success) {
          this.pickers = res.data.pickers || [];
          this.riders = res.data.riders || [];
        }
      } catch (err) {}
    },

    async fetchOrdersForCreate() {
      try {
        const res = await axios.get('/api/admin/sales/orders', { headers: this.authHeaders() });
        if (res.data.success) this.availableOrders = res.data.orders || [];
      } catch (err) {}
    },

    async fetchReturns() {
      this.loading = true;
      try {
        const res = await axios.get('/api/admin/sales-returns', {
          headers: this.authHeaders(),
          params: { status: this.filterStatus, search: this.search }
        });
        if (res.data.success) {
          this.returns = res.data.returns || [];
          this.summary = res.data.summary || this.summary;
          if (this.selectedReturn) {
            const refreshed = this.returns.find((x) => x.uid === this.selectedReturn.uid);
            if (refreshed) this.selectedReturn = refreshed;
          }
        }
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.loading = false;
      }
    },

    openDetail(r) {
      this.selectedReturn = r;
      this.processForm = {
        status: r.status,
        notes: r.notes || '',
        creditWallet: r.resolutionType === 'WALLET_REFUND',
        restockItems: false
      };
      if (this.detailModalInstance) this.detailModalInstance.show();
    },

    openAssignModal(r) {
      this.assignTarget = r;
      this.assignForm = {
        mode: r.assignmentMode === 'AUTO' ? 'AUTO' : 'MANUAL',
        pickerUserId: r.returnPicker?.userId || null,
        riderUserId: r.returnRider?.userId || null
      };
      if (this.assignModalInstance) this.assignModalInstance.show();
    },

    async quickAutoAssign(r) {
      this.busy = true;
      try {
        const res = await axios.post(`/api/admin/sales-returns/${r.source}/${r.returnId}/assign`, {
          mode: 'AUTO'
        }, { headers: this.authHeaders() });
        this.notify(res.data.message);
        await this.fetchReturns();
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.busy = false;
      }
    },

    async submitAssignment() {
      if (!this.assignTarget) return;
      this.busy = true;
      try {
        const payload = { mode: this.assignForm.mode };
        if (this.assignForm.mode === 'MANUAL') {
          payload.pickerUserId = this.assignForm.pickerUserId;
          payload.riderUserId = this.assignForm.riderUserId;
        }
        const res = await axios.post(`/api/admin/sales-returns/${this.assignTarget.source}/${this.assignTarget.returnId}/assign`, payload, {
          headers: this.authHeaders()
        });
        this.notify(res.data.message);
        if (this.assignModalInstance) this.assignModalInstance.hide();
        await this.fetchReturns();
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.busy = false;
      }
    },

    async updateReturnStatus() {
      if (!this.selectedReturn) return;
      this.busy = true;
      try {
        const res = await axios.post(
          `/api/admin/sales-returns/${this.selectedReturn.source}/${this.selectedReturn.returnId}/status`,
          this.processForm,
          { headers: this.authHeaders() }
        );
        this.notify(res.data.message);
        await this.fetchReturns();
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.busy = false;
      }
    },

    openCreateReturnModal() {
      this.createForm = {
        orderId: null,
        resolutionType: 'WALLET_REFUND',
        reason: 'Damaged or quality issue',
        assignmentMode: 'AUTO',
        pickerUserId: null,
        riderId: null,
        items: []
      };
      if (this.createModalInstance) this.createModalInstance.show();
    },

    onSelectCreateOrder() {
      const ord = this.createOrderObj;
      if (!ord) {
        this.createForm.items = [];
        return;
      }
      this.createForm.items = (ord.items || []).map((it) => ({
        orderItemId: it.orderItemId,
        productName: it.productName,
        unit: it.unit,
        price: it.price,
        maxQty: it.qty,
        qty: it.qty,
        selected: true
      }));
    },

    async submitCreateReturn() {
      const chosen = this.createForm.items.filter((x) => x.selected);
      if (chosen.length === 0) {
        this.notify('Select at least one item to return.', 'error');
        return;
      }
      this.busy = true;
      try {
        const res = await axios.post('/api/admin/sales-returns', {
          orderId: this.createForm.orderId,
          resolutionType: this.createForm.resolutionType,
          reason: this.createForm.reason,
          assignmentMode: this.createForm.assignmentMode,
          pickerUserId: this.createForm.pickerUserId,
          riderId: this.createForm.riderId,
          items: chosen.map((x) => ({ orderItemId: x.orderItemId, qty: x.qty, price: x.price }))
        }, { headers: this.authHeaders() });
        this.notify(res.data.message);
        if (this.createModalInstance) this.createModalInstance.hide();
        await this.fetchReturns();
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.busy = false;
      }
    },

    formatDate(d) {
      if (!d) return '—';
      const dt = new Date(d);
      if (isNaN(dt.getTime())) return '—';
      return dt.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    },

    returnBadge(s) {
      const map = {
        PENDING: 'bg-warning text-dark',
        PICKUP_ASSIGNED: 'bg-info text-dark',
        APPROVED: 'bg-primary',
        PICKED_UP: 'bg-info text-dark',
        DISPATCHED: 'bg-primary',
        REFUNDED: 'bg-success',
        COMPLETED: 'bg-success',
        DELIVERED: 'bg-success',
        REJECTED: 'bg-danger'
      };
      return map[s] || 'bg-secondary';
    }
  }
};
