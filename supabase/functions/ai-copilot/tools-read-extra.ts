// Read tools: Contracts, POs, Booking extras, Complaints, Payment methods, Service parts, Locations
export async function execReadExtra(name, input, sb) {
  switch(name){
    case 'get_contracts':
      {
        const limit = input.limit || 20;
        let q = sb.from('contracts').select('*, acc_employees(name)').order('created_at', {
          ascending: false
        }).limit(limit);
        if (input.status) q = q.eq('status', input.status);
        if (input.contract_type) q = q.eq('contract_type', input.contract_type);
        const { data } = await q;
        return {
          contracts: data || [],
          count: (data || []).length
        };
      }
    case 'get_purchase_orders':
      {
        const limit = input.limit || 20;
        let q = sb.from('purchase_orders').select('*, purchase_order_items(*)').order('created_at', {
          ascending: false
        }).limit(limit);
        if (input.status) q = q.eq('status', input.status);
        const { data } = await q;
        return {
          orders: data || [],
          count: (data || []).length
        };
      }
    case 'get_booking_extras':
      {
        const bookingId = input.booking_id;
        if (!bookingId) return {
          error: 'booking_id je povinný'
        };
        const [extrasR, catalogR] = await Promise.all([
          sb.from('booking_extras').select('*, extras_catalog(name, price_per_day)').eq('booking_id', bookingId),
          sb.from('extras_catalog').select('*').order('name')
        ]);
        return {
          extras: extrasR.data || [],
          catalog: catalogR.data || []
        };
      }
    case 'get_booking_complaints':
      {
        const limit = input.limit || 20;
        let q = sb.from('booking_complaints').select('*, profiles(full_name, email)').order('created_at', {
          ascending: false
        }).limit(limit);
        if (input.status) q = q.eq('status', input.status);
        const { data } = await q;
        return {
          complaints: data || [],
          count: (data || []).length
        };
      }
    case 'get_booking_cancellations':
      {
        const limit = input.limit || 20;
        const { data } = await sb.from('booking_cancellations').select('*').order('created_at', {
          ascending: false
        }).limit(limit);
        const totalRefund = (data || []).reduce((s, c)=>s + (c.refund_amount || 0), 0);
        return {
          cancellations: data || [],
          count: (data || []).length,
          total_refunded: totalRefund
        };
      }
    case 'get_payment_methods':
      {
        const userId = input.user_id;
        let q = sb.from('payment_methods').select('*');
        if (userId) q = q.eq('user_id', userId);
        q = q.order('created_at', {
          ascending: false
        }).limit(50);
        const { data } = await q;
        return {
          methods: data || [],
          count: (data || []).length
        };
      }
    case 'get_service_parts':
      {
        const scheduleId = input.schedule_id;
        let q = sb.from('service_parts').select('*, inventory(name, sku, stock, min_stock), maintenance_schedules(schedule_type)');
        if (scheduleId) q = q.eq('schedule_id', scheduleId);
        const { data } = await q;
        return {
          parts: data || [],
          count: (data || []).length
        };
      }
    case 'get_moto_locations':
      {
        const { data } = await sb.from('moto_locations').select('*, motorcycles(model, spz)').order('updated_at', {
          ascending: false
        }).limit(50);
        return {
          locations: data || [],
          count: (data || []).length
        };
      }
    case 'get_auto_order_rules':
      {
        const { data } = await sb.from('auto_order_rules').select('*, inventory(name, sku)').order('created_at', {
          ascending: false
        });
        return {
          rules: data || [],
          count: (data || []).length
        };
      }
    case 'get_notification_log':
      {
        const limit = input.limit || 30;
        const { data } = await sb.from('notification_log').select('*').order('created_at', {
          ascending: false
        }).limit(limit);
        return {
          notifications: data || [],
          count: (data || []).length
        };
      }
    case 'get_message_templates':
      {
        const [smsR, emailR] = await Promise.all([
          sb.from('message_templates').select('*').eq('channel', 'sms').order('slug'),
          sb.from('email_templates').select('*').order('slug')
        ]);
        return {
          sms_templates: smsR.data || [],
          email_templates: emailR.data || []
        };
      }
    case 'get_accessory_types':
      {
        const { data } = await sb.from('accessory_types').select('*').order('sort_order');
        return {
          types: data || [],
          count: (data || []).length
        };
      }
    case 'get_suppliers':
      {
        const { data } = await sb.from('suppliers').select('*').order('name');
        return {
          suppliers: data || [],
          count: (data || []).length
        };
      }
    case 'get_delivery_notes':
      {
        const limit = input.limit || 20;
        let q = sb.from('delivery_notes').select('*, invoices(number, total)').order('created_at', {
          ascending: false
        }).limit(limit);
        if (input.unmatched_only) q = q.is('matched_invoice_id', null);
        const { data } = await q;
        return {
          delivery_notes: data || [],
          count: (data || []).length
        };
      }
    case 'get_performance_stats':
      {
        // Tabulky moto_performance / branch_performance nic neplní (a sloupec updated_at nemají → dotaz dřív padal).
        const [motoR, branchR] = await Promise.all([
          sb.from('moto_performance').select('*').order('created_at', {
            ascending: false
          }).limit(30),
          sb.from('branch_performance').select('*').order('created_at', {
            ascending: false
          }).limit(10)
        ]);
        return {
          moto_performance: motoR.data || [],
          branch_performance: branchR.data || [],
          note: 'Tabulky se automaticky neplní — výkon poboček počítá analyze_branch_performance (pobočka rezervace + moto-dny), výkon motorek analyze_motorcycle_performance.'
        };
      }
    default:
      return null;
  }
}
