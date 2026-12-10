/**
 * VENDORED from web-base `scripts/profile_section_slots.mjs`
 * (hieudt007/web-base, master b10cc93b69c18fd6d756f49759f3e77ed698c971, blob 3082592115ba1b2471feb99ab1c82dd490021419). Fetched 2026-12-10 via GitHub MCP.
 * Copied verbatim except this header and the import rewires noted below.
 * Standalone except npm dep jsdom. Kept at scripts/profile_section_slots.mjs (NOT scripts/lib/) because xray_theme_sections.mjs imports it as ./profile_section_slots.mjs.
 * See src/vendor/README.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';

/**
 * ============================================================================
 * UNIVERSAL SECTION SLOT PROFILER & SEMANTIC INFERENCE MATRIX ENGINE
 * (Tri-Factor AST Profiler + Shopify OS 2.0 Domain Knowledge Co-pilot)
 * ============================================================================
 * 
 * Mục tiêu:
 * - "Chụp X-quang" toàn bộ cây DOM của bất kỳ section HTML/Liquid nào.
 * - MA TRẬN PHÁN ĐOÁN NGỮ NGHĨA 3 CHIỀU (Semantic Inference Matrix):
 *    [Chiều 1] Ngữ cảnh File / Section Scope (header, footer, cart, product, collection, review...)
 *    [Chiều 2] AST Semantics + Class CSS + Thẻ DOM + Vị trí Lặp (repeater, button, form, input)
 *    [Chiều 3] Chuẩn Shopify OS 2.0 Domain Knowledge (Settings bắt buộc, Endpoints, Hợp đồng Liquid)
 * - Tự động đề xuất:
 *    + Object Liquid chính xác (linklists, product, cart, collection, reviews)
 *    + Endpoints chuẩn (/cart/add, /cart/change, /cart/update, /cart/clear, /search/suggest, /contact#contact_form)
 *    + Sibling Differential Matrix (giữ nguyên nhánh điều kiện if/else, chống xóa sót markup)
 *    + Báo cáo kiểm định Domain Shopify: Bắt lỗi thiếu option sticky header, logo, facets, pagination...
 */

// ANSI Color helper for terminal output
const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  bgBlue: '\x1b[44m',
  bgMagenta: '\x1b[45m'
};

// ============================================================================
// 1. SECTION SCOPE DETECTOR
// ============================================================================
export function detectSectionScope(filePath = '', html = '') {
  const normalizedPath = (filePath || '').toLowerCase().replace(/\\/g, '/');
  const baseName = path.basename(normalizedPath, path.extname(normalizedPath));

  if (/header|announcement|top-bar/i.test(baseName)) return 'HEADER';
  if (/footer/i.test(baseName)) return 'FOOTER';
  if (/cart-drawer|cart-notification|main-cart|cart-items|cart/i.test(baseName)) return 'CART';
  if (/main-product|featured-product|product-quick-view|quickview/i.test(baseName)) return 'PRODUCT';
  if (/collection|popular-products|featured-collection|product-grid|product-markers/i.test(baseName)) return 'COLLECTION';
  if (/blog|article/i.test(baseName)) return 'BLOG_ARTICLE';
  if (/search|predictive-search/i.test(baseName)) return 'SEARCH';
  if (/review|testimonial/i.test(baseName)) return 'REVIEWS';
  if (/navigation|menu/i.test(baseName)) return 'NAVIGATION';

  // Fallback to HTML clues
  const htmlLower = (html || '').toLowerCase();
  if (htmlLower.includes('<header') || htmlLower.includes('class="header') || htmlLower.includes('header__inline-menu')) return 'HEADER';
  if (htmlLower.includes('<footer') || htmlLower.includes('class="footer')) return 'FOOTER';
  if (htmlLower.includes('cart-drawer') || htmlLower.includes('cart-items') || htmlLower.includes('cart__item')) return 'CART';
  if (htmlLower.includes('product-form') && htmlLower.includes('add-to-cart')) return 'PRODUCT';

  return 'GENERIC_SECTION';
}

function safeClassName(el) {
  if (!el) return '';
  if (typeof el.className === 'string') return el.className;
  if (el.className && typeof el.className.baseVal === 'string') return el.className.baseVal;
  return el.getAttribute ? (el.getAttribute('class') || '') : '';
}

function getDomPath(el) {
  if (!el || el.nodeType !== 1) return '';
  const stack = [];
  let curr = el;
  while (curr && curr.nodeType === 1 && curr.tagName.toLowerCase() !== 'body' && curr.tagName.toLowerCase() !== 'html') {
    let selector = curr.tagName.toLowerCase();
    if (curr.id) {
      selector += `#${curr.id}`;
      stack.unshift(selector);
      break;
    } else {
      const cls = safeClassName(curr).trim();
      if (cls) {
        selector += `.${cls.split(/\s+/).slice(0, 2).join('.')}`;
      }
    }
    stack.unshift(selector);
    curr = curr.parentElement;
  }
  return stack.join(' > ');
}

// ============================================================================
// 2. SHOPIFY OS 2.0 DOMAIN KNOWLEDGE BLUEPRINTS & CONTRACTS
// ============================================================================
export const SHOPIFY_DOMAIN_BLUEPRINTS = {
  HEADER: {
    sectionName: 'Header & Navigation Bar',
    description: 'Thanh điều hướng đầu trang và định danh cửa hàng chuẩn Shopify OS 2.0.',
    mandatoryFeatures: [
      {
        id: 'enable_sticky_header',
        label: 'Sticky Header Option',
        type: 'checkbox',
        default: true,
        description: 'Tùy chọn ghim menu khi cuộn trang (Sticky). Phải bọc <sticky-header> hoặc class header--sticky.',
        liquidSchema: {
          type: 'checkbox',
          id: 'enable_sticky_header',
          default: true,
          label: 'Enable sticky header'
        }
      },
      {
        id: 'menu',
        label: 'Navigation Linklist Dropdown',
        type: 'link_list',
        default: 'main-menu',
        description: 'Bắt buộc dùng link_list kết nối hệ thống Menu đa cấp của Shopify (main-menu), CẤM hardcode link tĩnh!',
        liquidSchema: {
          type: 'link_list',
          id: 'menu',
          default: 'main-menu',
          label: 'Menu'
        }
      },
      {
        id: 'logo',
        label: 'Brand Logo Picker & Width Slider',
        type: 'image_picker',
        description: 'Cho phép chủ shop tải logo riêng và kéo thanh trượt độ rộng logo (logo_width 50-250px).',
        liquidSchema: [
          { type: 'image_picker', id: 'logo', label: 'Logo image' },
          { type: 'range', id: 'logo_width', min: 50, max: 250, step: 10, default: 100, unit: 'px', label: 'Custom logo width' }
        ]
      },
      {
        id: 'color_scheme',
        label: 'Color Scheme Selector',
        type: 'color_scheme',
        default: 'background-1',
        description: 'Bảng màu chuẩn hóa OS 2.0 cho header.'
      },
      {
        id: 'cart_count_bubble',
        label: 'Live Cart Bubble Counter',
        type: 'feature',
        description: 'Hiển thị số lượng giỏ hàng động từ {{ cart.item_count }}, ẩn khi = 0.'
      }
    ]
  },
  FOOTER: {
    sectionName: 'Footer & Site Identity',
    description: 'Chân trang, thông tin doanh nghiệp, chính sách và liên kết mạng xã hội.',
    mandatoryFeatures: [
      {
        id: 'blocks_link_list',
        label: 'Navigation Column Blocks',
        type: 'block:link_list',
        description: 'Các cột menu điều hướng, chính sách, danh mục phải dùng block type "link_list".'
      },
      {
        id: 'newsletter_enable',
        label: 'Newsletter Subscription Form',
        type: 'checkbox',
        default: true,
        description: 'Form đăng ký nhận tin tức (/contact#contact_form).'
      },
      {
        id: 'enable_country_selector',
        label: 'Country / Currency Switcher',
        type: 'checkbox',
        default: true,
        description: 'Bộ chọn quốc gia và tiền tệ từ localization.'
      },
      {
        id: 'payment_enable',
        label: 'Payment Method Badges',
        type: 'checkbox',
        default: true,
        description: 'Hiển thị icon các cổng thanh toán hỗ trợ (shop.enabled_payment_types).'
      }
    ]
  },
  CART: {
    sectionName: 'Cart & Cart Drawer',
    description: 'Giỏ hàng chính và ngăn kéo giỏ hàng (Cart Drawer) với các API AJAX chuẩn.',
    mandatoryFeatures: [
      {
        id: 'cart_line_items_loop',
        label: 'Dynamic Line Items Loop',
        type: 'loop',
        description: 'Vòng lặp {% for item in cart.items %} duyệt qua các sản phẩm trong giỏ hàng.'
      },
      {
        id: 'cart_ajax_endpoints',
        label: 'AJAX Cart Endpoints Support',
        type: 'endpoints',
        description: 'Hỗ trợ 4 endpoint: /cart/add, /cart/change, /cart/update, /cart/clear qua api-bridge.js hoặc native fetch.'
      },
      {
        id: 'free_shipping_progress',
        label: 'Free Shipping Threshold Bar',
        type: 'feature',
        description: 'Thanh tiến trình đạt hạn mức miễn phí vận chuyển.'
      },
      {
        id: 'cart_empty_state',
        label: 'Empty Cart Fallback',
        type: 'conditional',
        description: 'Giao diện khi giỏ hàng trống ({% if cart.item_count == 0 %}) có nút Tiếp tục mua sắm.'
      }
    ]
  },
  PRODUCT: {
    sectionName: 'Product Details & Buy Box',
    description: 'Trang chi tiết sản phẩm / Khối sản phẩm nổi bật với đầy đủ chức năng thương mại.',
    mandatoryFeatures: [
      {
        id: 'variant_picker',
        label: 'Variant Swatch / Dropdown Picker',
        type: 'feature',
        description: 'Bộ chọn biến thể (màu sắc, kích cỡ) cập nhật AJAX giá tiền và tình trạng kho.'
      },
      {
        id: 'quantity_selector',
        label: 'Quantity Stepper Input',
        type: 'feature',
        description: 'Ô nhập số lượng có nút +/- và name="quantity".'
      },
      {
        id: 'buy_buttons',
        label: 'Add to Cart & Dynamic Checkout Buttons',
        type: 'feature',
        description: 'Nút Thêm vào giỏ hàng + Nút thanh toán nhanh (Shop Pay/PayPal).'
      },
      {
        id: 'product_media_gallery',
        label: 'Media Gallery with Thumbnails & Zoom',
        type: 'feature',
        description: 'Thư viện ảnh sản phẩm nhiều góc chụp.'
      }
    ]
  },
  COLLECTION: {
    sectionName: 'Collection & Product Grid',
    description: 'Lưới sản phẩm, danh mục với bộ lọc thuộc tính và phân trang.',
    mandatoryFeatures: [
      {
        id: 'products_per_page',
        label: 'Products Per Page Slider',
        type: 'range',
        default: 16,
        description: 'Số sản phẩm trên mỗi trang phân trang.'
      },
      {
        id: 'enable_filtering',
        label: 'Facets Filter (Bộ lọc thuộc tính)',
        type: 'checkbox',
        default: true,
        description: 'Lọc giá tiền (price_range), phân loại, tồn kho từ collection.filters.'
      },
      {
        id: 'enable_sorting',
        label: 'Sorting Dropdown (Sắp xếp)',
        type: 'checkbox',
        default: true,
        description: 'Sắp xếp theo giá, mới nhất, bán chạy.'
      },
      {
        id: 'pagination',
        label: 'OS 2.0 Pagination Bar',
        type: 'feature',
        description: 'Thanh phân trang {{ paginate | default_pagination }}.'
      }
    ]
  },
  REVIEWS: {
    sectionName: 'Product Reviews & Ratings',
    description: 'Đánh giá sản phẩm, xếp hạng sao và bình luận của khách hàng.',
    mandatoryFeatures: [
      {
        id: 'rating_stars',
        label: 'Average Rating Stars Summary',
        type: 'feature',
        description: 'Xếp hạng sao trung bình từ product.metafields.reviews.rating.value.'
      },
      {
        id: 'reviews_count',
        label: 'Review Count Badge',
        type: 'feature',
        description: 'Tổng số lượt đánh giá từ product.metafields.reviews.rating_count.'
      },
      {
        id: 'review_endpoint',
        label: 'Review App Endpoints',
        type: 'endpoint',
        description: 'Tích hợp endpoint GET/POST /apps/reviews/api hoặc Judge.me metafields.'
      }
    ]
  }
};

// ============================================================================
// 3. MULTI-FACTOR SEMANTIC INFERENCE MATRIX CLASSIFIER
// ============================================================================
export function classifySlot(el, type, value, isInsideLoop, containerEntity = 'unknown', sectionScope = 'GENERIC_SECTION') {
  const tagName = el.tagName.toLowerCase();
  const classes = safeClassName(el).toLowerCase();
  const parentClasses = safeClassName(el.parentElement).toLowerCase();
  const valLower = (value || '').toLowerCase();
  const hrefOrAction = (el.getAttribute('href') || el.getAttribute('action') || '').toLowerCase();

  // --------------------------------------------------------------------------
  // A. SCOPE: HEADER
  // --------------------------------------------------------------------------
  if (sectionScope === 'HEADER') {
    // Menu & Linklist
    if (isInsideLoop && (classes.includes('menu') || classes.includes('nav') || classes.includes('list-menu') || el.closest('nav, .header__inline-menu, .menu-drawer'))) {
      if (type === 'text') {
        return {
          role: 'navigation_link_title',
          scope: 'linklist',
          entity: 'Link',
          suggestedId: 'link.title',
          liquid: '{{ link.title }}',
          domainContract: 'linklists[section.settings.menu].links'
        };
      }
      if (type === 'link') {
        return {
          role: 'navigation_link_url',
          scope: 'linklist',
          entity: 'Link',
          suggestedId: 'link.url',
          liquid: '{{ link.url }}',
          domainContract: 'linklists[section.settings.menu].links'
        };
      }
    }

    // Country/Currency Disclosure
    if (isInsideLoop && (classes.includes('disclosure') || classes.includes('country') || el.closest('#HeaderCountryList, #HeaderCountryListMobile'))) {
      if (type === 'text') {
        return {
          role: 'country_name',
          scope: 'localization',
          entity: 'Country',
          suggestedId: 'country.name',
          liquid: '{{ country.name }} ({{ country.currency.iso_code }} {{ country.currency.symbol }})',
          domainContract: 'localization.available_countries'
        };
      }
      if (type === 'link') {
        return {
          role: 'country_endpoint',
          scope: 'endpoint',
          entity: 'Localization',
          suggestedId: 'routes.localization_url',
          liquid: 'POST /localization',
          endpoint: 'POST /localization'
        };
      }
    }

    // Logo
    if (classes.includes('logo') || el.closest('.header__heading, .header__heading-logo, .header__logo')) {
      if (type === 'image') {
        return {
          role: 'brand_logo',
          scope: 'setting',
          entity: 'Section',
          suggestedId: 'logo',
          liquid: '{{ section.settings.logo | image_url: width: section.settings.logo_width | default: "logo.png" | asset_url }}',
          domainContract: 'section.settings.logo'
        };
      }
      if (type === 'link') {
        return {
          role: 'brand_home_link',
          scope: 'route',
          entity: 'Route',
          suggestedId: 'routes.root_url',
          liquid: '{{ routes.root_url | default: "/" }}'
        };
      }
    }

    // Cart Bubble
    if (classes.includes('cart') || el.closest('.header__icon--cart, [data-cart]')) {
      if (type === 'text' && (/\d+/.test(value) || classes.includes('count') || classes.includes('bubble'))) {
        return {
          role: 'cart_count_bubble',
          scope: 'domain',
          entity: 'Cart',
          suggestedId: 'cart.item_count',
          liquid: '{{ cart.item_count }}',
          conditionalSnippet: '{% if cart.item_count > 0 %}<span class="cart-count-bubble">{{ cart.item_count }}</span>{% endif %}'
        };
      }
      if (type === 'link') {
        return {
          role: 'cart_link',
          scope: 'route',
          entity: 'Route',
          suggestedId: 'routes.cart_url',
          liquid: '{{ routes.cart_url | default: "/cart" }}',
          endpoint: 'GET /cart (hoặc publish "cart:open" cho Drawer)'
        };
      }
    }

    // Search Trigger
    if (classes.includes('search') || el.closest('.header__search, details-modal.header__search')) {
      if (type === 'link') {
        return {
          role: 'search_endpoint',
          scope: 'route',
          entity: 'Route',
          suggestedId: 'routes.predictive_search_url',
          liquid: '{{ routes.predictive_search_url | default: "/search/suggest" }}',
          endpoint: 'GET /search/suggest.json'
        };
      }
    }
  }

  // --------------------------------------------------------------------------
  // B. SCOPE: FOOTER
  // --------------------------------------------------------------------------
  if (sectionScope === 'FOOTER') {
    if (isInsideLoop && (classes.includes('menu') || classes.includes('list') || el.closest('.footer-block--menu, [class*="footer__menu"]'))) {
      if (type === 'text') {
        return {
          role: 'footer_link_title',
          scope: 'linklist',
          entity: 'Link',
          suggestedId: 'link.title',
          liquid: '{{ link.title }}',
          domainContract: 'linklists[block.settings.menu].links'
        };
      }
      if (type === 'link') {
        return {
          role: 'footer_link_url',
          scope: 'linklist',
          entity: 'Link',
          suggestedId: 'link.url',
          liquid: '{{ link.url }}',
          domainContract: 'linklists[block.settings.menu].links'
        };
      }
    }

    if (classes.includes('newsletter') || el.closest('form[action*="contact"], .footer__newsletter')) {
      if (type === 'link') {
        return {
          role: 'newsletter_endpoint',
          scope: 'form_endpoint',
          entity: 'Customer',
          suggestedId: 'routes.contact_url',
          liquid: 'form "customer", class: "newsletter-form"',
          endpoint: 'POST /contact#contact_form'
        };
      }
    }
  }

  // --------------------------------------------------------------------------
  // C. SCOPE: CART & CART DRAWER
  // --------------------------------------------------------------------------
  if (sectionScope === 'CART' || classes.includes('cart-drawer') || classes.includes('cart-items')) {
    if (isInsideLoop) {
      if (type === 'text') {
        if (classes.includes('title') || classes.includes('product-name')) {
          return { role: 'cart_item_title', scope: 'domain', entity: 'LineItem', suggestedId: 'item.product.title', liquid: '{{ item.product.title }}' };
        }
        if (classes.includes('variant') || classes.includes('option')) {
          return { role: 'cart_item_variant', scope: 'domain', entity: 'LineItem', suggestedId: 'item.variant.title', liquid: '{{ item.variant.title }}' };
        }
        if (classes.includes('price') || classes.includes('total') || /^\s*[$₫€£¥]/.test(value)) {
          return { role: 'cart_item_final_price', scope: 'domain', entity: 'LineItem', suggestedId: 'item.final_line_price', liquid: '{{ item.final_line_price | money }}' };
        }
        if (classes.includes('quantity') || classes.includes('qty')) {
          return { role: 'cart_item_quantity', scope: 'domain', entity: 'LineItem', suggestedId: 'item.quantity', liquid: '{{ item.quantity }}' };
        }
      }
      if (type === 'image') {
        return { role: 'cart_item_image', scope: 'domain', entity: 'LineItem', suggestedId: 'item.image', liquid: '{{ item.image | image_url: width: 300 }}' };
      }
      if (type === 'link') {
        if (classes.includes('remove') || classes.includes('delete') || hrefOrAction.includes('quantity=0')) {
          return {
            role: 'cart_remove_endpoint',
            scope: 'endpoint',
            entity: 'CartAction',
            suggestedId: 'cart_change_remove',
            liquid: '{{ routes.cart_change_url }}?id={{ item.key }}&quantity=0',
            endpoint: 'POST /cart/change.js (Payload: { id: item.key, quantity: 0 })'
          };
        }
        return { role: 'cart_item_url', scope: 'domain', entity: 'LineItem', suggestedId: 'item.url', liquid: '{{ item.url }}' };
      }
    }

    // Outside loop Cart elements
    if (classes.includes('subtotal') || classes.includes('totals') || parentClasses.includes('totals')) {
      if (type === 'text') {
        return { role: 'cart_subtotal_price', scope: 'domain', entity: 'Cart', suggestedId: 'cart.total_price', liquid: '{{ cart.total_price | money }}' };
      }
    }

    if (classes.includes('shipping') || classes.includes('free-shipping') || classes.includes('threshold')) {
      return {
        role: 'free_shipping_progress',
        scope: 'domain',
        entity: 'Cart',
        suggestedId: 'settings.free_shipping_threshold',
        liquid: '{{ settings.free_shipping_threshold | minus: cart.total_price | money }}'
      };
    }

    if (tagName === 'button' && (el.getAttribute('name') === 'checkout' || classes.includes('checkout'))) {
      return {
        role: 'checkout_endpoint',
        scope: 'endpoint',
        entity: 'Checkout',
        suggestedId: 'routes.cart_url',
        liquid: 'POST /checkout',
        endpoint: 'POST /checkout'
      };
    }
  }

  // --------------------------------------------------------------------------
  // D. SCOPE: REVIEWS & TESTIMONIALS
  // --------------------------------------------------------------------------
  if (classes.includes('star') || classes.includes('rating') || classes.includes('review') || classes.includes('judge') || sectionScope === 'REVIEWS') {
    if (classes.includes('star') || classes.includes('rating')) {
      return {
        role: 'review_rating_stars',
        scope: 'domain',
        entity: 'Review',
        suggestedId: 'product.metafields.reviews.rating.value',
        liquid: '{{ product.metafields.reviews.rating.value | default: 5.0 }}',
        endpoint: 'GET /apps/reviews/api/products/{{ product.id }}/reviews'
      };
    }
    if (classes.includes('count') && /\d+/.test(value)) {
      return {
        role: 'review_count_badge',
        scope: 'domain',
        entity: 'Review',
        suggestedId: 'product.metafields.reviews.rating_count',
        liquid: '{{ product.metafields.reviews.rating_count | default: 0 }} reviews',
        endpoint: 'GET /apps/reviews/api/products/{{ product.id }}/reviews'
      };
    }
  }

  // --------------------------------------------------------------------------
  // E. GENERAL DOMAIN DROPS IN LOOPS (Product, Article, Item)
  // --------------------------------------------------------------------------
  if (isInsideLoop) {
    if (type === 'text') {
      if (classes.includes('title') || parentClasses.includes('title') || tagName === 'h3' || tagName === 'h4') {
        if (containerEntity === 'product' || classes.includes('card__title') || classes.includes('product')) {
          return { role: 'product_title', scope: 'domain', entity: 'Product', suggestedId: 'product.title', liquid: '{{ product.title }}' };
        }
        if (containerEntity === 'article' || classes.includes('article')) {
          return { role: 'article_title', scope: 'domain', entity: 'Article', suggestedId: 'article.title', liquid: '{{ article.title }}' };
        }
        return { role: 'item_title', scope: 'domain', entity: 'Item', suggestedId: 'item.title', liquid: '{{ item.title }}' };
      }
      if (classes.includes('vendor')) {
        return { role: 'product_vendor', scope: 'domain', entity: 'Product', suggestedId: 'product.vendor', liquid: '{{ product.vendor | default: shop.name }}' };
      }
      if (classes.includes('price') || parentClasses.includes('price') || /^\s*[$₫€£¥]/.test(value)) {
        if (classes.includes('compare')) {
          return { role: 'compare_price', scope: 'domain', entity: 'Product', suggestedId: 'product.compare_at_price', liquid: '{{ product.compare_at_price | money }}' };
        }
        return { role: 'price', scope: 'domain', entity: 'Product', suggestedId: 'product.price', liquid: '{{ product.price | money }}' };
      }
      if (classes.includes('badge') || parentClasses.includes('badge') || classes.includes('tag')) {
        return { role: 'badge', scope: 'variant_condition', entity: 'Product', suggestedId: 'badge' };
      }
    }
    if (type === 'image') {
      if (classes.includes('second') || classes.includes('hover')) {
        return { role: 'product_secondary_image', scope: 'domain', entity: 'Product', suggestedId: 'product.images[1]', liquid: '{{ product.images[1] | image_url: width: 533 }}' };
      }
      return { role: 'product_image', scope: 'domain', entity: 'Product', suggestedId: 'product.featured_image', liquid: '{{ product.featured_image | default: product.images.first | image_url: width: 533 }}' };
    }
    if (type === 'link') {
      if (hrefOrAction.includes('/cart/add') || classes.includes('add-to-cart') || el.closest('product-form, form[action*="/cart/add"]')) {
        return {
          role: 'add_to_cart_endpoint',
          scope: 'endpoint',
          entity: 'ProductForm',
          suggestedId: 'routes.cart_add_url',
          liquid: 'form "product", product',
          endpoint: 'POST /cart/add'
        };
      }
      return { role: 'product_url', scope: 'domain', entity: 'Product', suggestedId: 'product.url', liquid: '{{ product.url }}' };
    }
  }

  // --------------------------------------------------------------------------
  // F. OUTSIDE LOOP (Section Settings cấp Merchant)
  // --------------------------------------------------------------------------
  if (type === 'text') {
    if (/^h[1-6]$/.test(tagName) || classes.includes('title') || classes.includes('heading')) {
      return { role: 'heading', scope: 'setting', entity: 'Section', suggestedId: 'heading', liquid: '{{ section.settings.heading }}' };
    }
    if (classes.includes('subtitle') || classes.includes('subheading') || parentClasses.includes('subtitle')) {
      return { role: 'subheading', scope: 'setting', entity: 'Section', suggestedId: 'subheading', liquid: '{{ section.settings.subheading }}' };
    }
    if (classes.includes('description') || tagName === 'p' || classes.includes('rte')) {
      return { role: 'description', scope: 'setting', entity: 'Section', suggestedId: 'description', liquid: '{{ section.settings.description }}' };
    }
    if (tagName === 'button' || el.closest('a.button, a.btn, .card__button') || classes.includes('button') || classes.includes('btn')) {
      return { role: 'button_label', scope: 'setting', entity: 'Section', suggestedId: 'button_label', liquid: '{{ section.settings.button_label }}' };
    }
    return { role: 'text', scope: 'setting', entity: 'Section', suggestedId: 'text', liquid: '{{ section.settings.text }}' };
  }

  if (type === 'image') {
    return { role: 'image', scope: 'setting', entity: 'Section', suggestedId: 'image', liquid: '{{ section.settings.image | image_url }}' };
  }

  if (type === 'link') {
    if (classes.includes('button') || el.closest('.button, .btn')) {
      return { role: 'button_link', scope: 'setting', entity: 'Section', suggestedId: 'button_link', liquid: '{{ section.settings.button_link }}' };
    }
    return { role: 'url', scope: 'setting', entity: 'Section', suggestedId: 'link', liquid: '{{ section.settings.link }}' };
  }

  return { role: 'unknown', scope: 'unknown', entity: 'unknown' };
}

// ============================================================================
// 4. AUDIT SHOPIFY DOMAIN COMPLIANCE
// ============================================================================
export function auditDomainCompliance(sectionScope, domRoot, existingSchemaJson = null, rawHtml = '') {
  const blueprint = SHOPIFY_DOMAIN_BLUEPRINTS[sectionScope];
  if (!blueprint) {
    return {
      sectionScope,
      sectionName: 'Generic Marketing Section',
      features: [],
      missingSettings: [],
      recommendedSchemaAdditions: []
    };
  }

  const existingSettings = Array.isArray(existingSchemaJson?.settings) ? existingSchemaJson.settings : [];
  const existingSettingIds = new Set(existingSettings.map(s => s.id));
  const existingBlocks = Array.isArray(existingSchemaJson?.blocks) ? existingSchemaJson.blocks : [];
  const existingBlockTypes = new Set(existingBlocks.map(b => b.type));

  const featuresAudit = [];
  const missingSettings = [];
  const recommendedSchemaAdditions = [];

  for (const feat of blueprint.mandatoryFeatures) {
    let isPresent = false;
    let presentReason = '';

    if (feat.type === 'checkbox' || feat.type === 'range' || feat.type === 'link_list' || feat.type === 'image_picker' || feat.type === 'color_scheme') {
      if (existingSettingIds.has(feat.id)) {
        isPresent = true;
        presentReason = `Schema đã khai báo setting: "${feat.id}"`;
      } else if (rawHtml.includes(`section.settings.${feat.id}`)) {
        isPresent = true;
        presentReason = `Liquid đang sử dụng: section.settings.${feat.id}`;
      } else {
        isPresent = false;
        missingSettings.push(feat.id);
        if (feat.liquidSchema) {
          if (Array.isArray(feat.liquidSchema)) {
            recommendedSchemaAdditions.push(...feat.liquidSchema);
          } else {
            recommendedSchemaAdditions.push(feat.liquidSchema);
          }
        }
      }
    } else if (feat.type.startsWith('block:')) {
      const blockType = feat.type.split(':')[1];
      if (existingBlockTypes.has(blockType)) {
        isPresent = true;
        presentReason = `Schema đã có block type: "${blockType}"`;
      } else {
        isPresent = false;
        missingSettings.push(`block:${blockType}`);
      }
    } else if (feat.type === 'feature' || feat.type === 'loop' || feat.type === 'endpoints') {
      // Kiểm tra trong DOM / Raw HTML
      if (feat.id === 'enable_sticky_header' && (rawHtml.includes('sticky-header') || rawHtml.includes('header--sticky'))) {
        isPresent = true;
        presentReason = 'Đã có web component <sticky-header> hoặc class sticky';
      } else if (feat.id === 'cart_count_bubble' && (rawHtml.includes('cart.item_count') || domRoot.querySelector('.cart-count-bubble, [data-cart-count]'))) {
        isPresent = true;
        presentReason = 'Đã có phần tử đếm số lượng giỏ hàng cart.item_count';
      } else if (feat.id === 'cart_line_items_loop' && rawHtml.includes('for item in cart.items')) {
        isPresent = true;
        presentReason = 'Đã có vòng lặp duyệt cart.items';
      } else if (feat.id === 'cart_ajax_endpoints' && (rawHtml.includes('/cart/add') || rawHtml.includes('/cart/change'))) {
        isPresent = true;
        presentReason = 'Đã kết nối endpoint giỏ hàng /cart/change hoặc /cart/add';
      } else {
        isPresent = false;
        missingSettings.push(feat.id);
      }
    }

    featuresAudit.push({
      ...feat,
      isPresent,
      presentReason
    });
  }

  return {
    sectionScope,
    sectionName: blueprint.sectionName,
    description: blueprint.description,
    features: featuresAudit,
    missingSettings,
    recommendedSchemaAdditions
  };
}

// ============================================================================
// 5. PROFILE SECTION (MAIN AST PROFILER)
// ============================================================================
export function profileSection(fileContent, options = {}) {
  const filePath = options.filePath || '';
  let htmlPart = fileContent;
  let leadingLiquid = '';
  let trailingSchema = '';
  let parsedSchema = null;

  const schemaMatch = fileContent.match(/\{%\s*schema\s*%\}[\s\S]*?\{%\s*endschema\s*%\}[\s\r\n]*$/);
  if (schemaMatch) {
    trailingSchema = schemaMatch[0];
    htmlPart = htmlPart.replace(trailingSchema, '');
    try {
      const rawJson = trailingSchema.replace(/\{%\s*schema\s*%\}/, '').replace(/\{%\s*endschema\s*%\}/, '').trim();
      parsedSchema = JSON.parse(rawJson);
    } catch {
      // Ignored malformed schema
    }
  }

  const sectionScope = detectSectionScope(filePath, fileContent);

  const dom = new JSDOM(htmlPart);
  const document = dom.window.document;
  const root = document.body;

  // 0. Phát hiện Color Scheme class ở cấp Section
  let detectedColorScheme = null;
  const colorSchemeRegex = /(color-background-[0-9a-z\-]+|color-scheme-[0-9a-z\-]+)/i;
  const colorSchemeCandidates = Array.from(root.querySelectorAll('[class*="color-background"], [class*="color-scheme"]'));
  if (root.firstElementChild && safeClassName(root.firstElementChild).match(colorSchemeRegex)) {
    colorSchemeCandidates.unshift(root.firstElementChild);
  }
  for (const el of colorSchemeCandidates) {
    const match = safeClassName(el).match(colorSchemeRegex);
    if (match) {
      detectedColorScheme = {
        className: match[1],
        elementPath: getDomPath(el),
        suggestedSetting: `color-{{ section.settings.color_scheme | default: '${match[1].replace('color-', '')}' }}`
      };
      break;
    }
  }

  // 1. Phân Vùng Kiến Trúc (Zone Detection)
  const zones = {
    sectionHeader: null,
    loopContainers: [],
    sectionFooter: null,
    standaloneSlots: []
  };

  const headerCandidate = root.querySelector('.section-top, .section-header, .section__header, .titles, .title-wrapper');
  if (headerCandidate) {
    zones.sectionHeader = {
      domPath: getDomPath(headerCandidate),
      element: headerCandidate
    };
  }

  // 2. Phát hiện Vòng Lặp & Repeating Containers
  const allElements = Array.from(root.querySelectorAll('*'));
  const inspectedContainers = new Set();
  const repeatingGroups = [];

  for (const el of allElements) {
    const children = Array.from(el.children).filter(c => c.nodeType === 1 && !['script', 'style'].includes(c.tagName.toLowerCase()));
    if (children.length >= 2) {
      const signatures = new Map();
      for (const child of children) {
        const primaryClass = safeClassName(child).trim().split(/\s+/)[0] || '';
        const sig = `${child.tagName.toLowerCase()}${primaryClass ? '.' + primaryClass : ''}`;
        if (!signatures.has(sig)) signatures.set(sig, []);
        signatures.get(sig).push(child);
      }

      for (const [sig, items] of signatures.entries()) {
        if (items.length >= 2 && !inspectedContainers.has(el)) {
          const firstItemClasses = safeClassName(items[0]).toLowerCase();
          const containerClasses = safeClassName(el).toLowerCase();
          const isBusinessItem = items[0].tagName.toLowerCase() === 'li' ||
                                 firstItemClasses.includes('item') ||
                                 firstItemClasses.includes('card') ||
                                 firstItemClasses.includes('slide') ||
                                 firstItemClasses.includes('col') ||
                                 firstItemClasses.includes('menu') ||
                                 containerClasses.includes('grid') ||
                                 containerClasses.includes('wrapper') ||
                                 containerClasses.includes('list') ||
                                 containerClasses.includes('nav') ||
                                 containerClasses.includes('swiper');

          if (isBusinessItem) {
            inspectedContainers.add(el);
            repeatingGroups.push({
              containerSelector: getDomPath(el),
              itemSignature: sig,
              count: items.length,
              containerEl: el,
              items
            });
          }
        }
      }
    }
  }

  zones.loopContainers = repeatingGroups;

  const loopElements = new Set();
  for (const group of repeatingGroups) {
    for (const item of group.items) {
      loopElements.add(item);
      item.querySelectorAll('*').forEach(descendant => loopElements.add(descendant));
    }
  }

  // 3. Quét Toàn Bộ Text Slots với Semantic Matrix
  const textSlots = [];
  const walker = document.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */, {
    acceptNode(node) {
      const text = node.textContent.trim();
      if (!text) return 2; // REJECT
      if (['script', 'style'].includes(node.parentElement?.tagName.toLowerCase())) return 2;
      return 1; // ACCEPT
    }
  });

  let currentNode;
  while ((currentNode = walker.nextNode())) {
    const parent = currentNode.parentElement;
    if (!parent) continue;
    const text = currentNode.textContent.trim();
    if (text.startsWith('{%') && text.endsWith('%}')) continue;
    if (text.startsWith('{{') && text.endsWith('}}')) continue;

    const isInsideLoop = loopElements.has(parent);
    let containerEntity = 'unknown';
    if (isInsideLoop) {
      const loopParent = parent.closest('.collection-product-card, .card--product, [data-product], .article-card, .blog-post, .menu-drawer__menu, .list-menu');
      if (loopParent) {
        const lpClass = safeClassName(loopParent).toLowerCase();
        if (lpClass.includes('product')) containerEntity = 'product';
        else if (lpClass.includes('article') || lpClass.includes('blog')) containerEntity = 'article';
        else if (lpClass.includes('menu') || lpClass.includes('list-menu')) containerEntity = 'menu';
      }
    }
    const classification = classifySlot(parent, 'text', text, isInsideLoop, containerEntity, sectionScope);

    textSlots.push({
      type: 'text',
      text,
      domPath: getDomPath(parent),
      tagName: parent.tagName.toLowerCase(),
      isInsideLoop,
      classification
    });
  }

  // 4. Quét Toàn Bộ Media / Image Slots
  const imageSlots = [];
  root.querySelectorAll('img, source, video').forEach(mediaEl => {
    const src = mediaEl.getAttribute('src') || mediaEl.getAttribute('srcset') || '';
    const alt = mediaEl.getAttribute('alt') || '';
    const isInsideLoop = loopElements.has(mediaEl);
    imageSlots.push({
      type: 'image',
      src,
      alt,
      domPath: getDomPath(mediaEl),
      isInsideLoop,
      classification: classifySlot(mediaEl, 'image', src, isInsideLoop, isInsideLoop ? 'product' : 'unknown', sectionScope)
    });
  });

  // 5. Quét Toàn Bộ URL / Link Slots
  const linkSlots = [];
  root.querySelectorAll('a[href], form[action]').forEach(linkEl => {
    const href = linkEl.getAttribute('href') || linkEl.getAttribute('action') || '';
    if (href.startsWith('#') && href.length <= 1) return;
    const isInsideLoop = loopElements.has(linkEl);
    linkSlots.push({
      type: 'link',
      url: href,
      anchorText: linkEl.textContent.trim().slice(0, 40),
      domPath: getDomPath(linkEl),
      isInsideLoop,
      classification: classifySlot(linkEl, 'link', href, isInsideLoop, isInsideLoop ? 'product' : 'unknown', sectionScope)
    });
  });

  // 6. SIBLING DIFFERENTIAL MATRIX
  const siblingMatrices = [];
  for (const group of repeatingGroups) {
    const { items, itemSignature, containerSelector } = group;
    const n = items.length;
    const featureMap = new Map();

    items.forEach((itemEl, idx) => {
      const itemIndex = idx + 1;
      const descendants = Array.from(itemEl.querySelectorAll('*'));
      
      for (const d of descendants) {
        const classes = safeClassName(d).toLowerCase().split(/\s+/).filter(Boolean);
        const keys = [];

        if (classes.some(c => c.includes('badge') || c.includes('tag'))) {
          const badgeClass = classes.find(c => c.includes('badge') || c.includes('tag')) || 'badge';
          keys.push({ key: `Badge: .${badgeClass}`, el: d, type: 'badge' });
        }
        if (classes.some(c => c.includes('sale') || c.includes('discount'))) {
          keys.push({ key: `Sale Condition: .${classes.find(c => c.includes('sale'))}`, el: d, type: 'sale' });
        }
        if (classes.some(c => c.includes('soldout') || c.includes('sold-out'))) {
          keys.push({ key: `Sold Out Condition: .${classes.find(c => c.includes('sold'))}`, el: d, type: 'soldout' });
        }
        if (classes.some(c => c.includes('swatch') || c.includes('color'))) {
          keys.push({ key: `Color Swatches: .${classes.find(c => c.includes('swatch') || c.includes('color'))}`, el: d, type: 'swatch' });
        }
        if (classes.some(c => c.includes('second') || c.includes('hover'))) {
          keys.push({ key: `Hover/Second Image: .${classes.find(c => c.includes('second') || c.includes('hover'))}`, el: d, type: 'second_image' });
        }
        if (classes.some(c => c.includes('compare'))) {
          keys.push({ key: `Compare Price Strike: .${classes.find(c => c.includes('compare'))}`, el: d, type: 'compare_price' });
        }
        if (d.tagName.toLowerCase() === 'input' && d.type === 'radio') {
          keys.push({ key: `Radio Variant Input (${d.name || d.value})`, el: d, type: 'variant_input' });
        }

        for (const { key, el, type } of keys) {
          if (!featureMap.has(key)) {
            featureMap.set(key, {
              key,
              type,
              presentIn: [],
              absentIn: [],
              sampleSnippet: el.outerHTML.slice(0, 180),
              sampleText: el.textContent.trim().slice(0, 60),
              selector: getDomPath(el)
            });
          }
          const feat = featureMap.get(key);
          if (!feat.presentIn.includes(itemIndex)) {
            feat.presentIn.push(itemIndex);
          }
        }
      }
    });

    const differentialFeatures = [];
    for (const [key, feat] of featureMap.entries()) {
      feat.absentIn = Array.from({ length: n }, (_, i) => i + 1).filter(idx => !feat.presentIn.includes(idx));
      const isConditional = feat.presentIn.length < n;
      let recommendedLiquidCondition = '';

      if (feat.type === 'sale') {
        recommendedLiquidCondition = '{% if product.compare_at_price > product.price %}';
      } else if (feat.type === 'soldout') {
        recommendedLiquidCondition = '{% unless product.available %}';
      } else if (feat.type === 'badge') {
        if (feat.sampleText.toLowerCase().includes('new')) {
          recommendedLiquidCondition = "{% if product.tags contains 'new' %}";
        } else if (feat.sampleText.toLowerCase().includes('sale')) {
          recommendedLiquidCondition = "{% if product.compare_at_price > product.price %}";
        } else {
          recommendedLiquidCondition = "{% if card_badge != blank %}";
        }
      } else if (feat.type === 'compare_price') {
        recommendedLiquidCondition = '{% if product.compare_at_price > product.price %}';
      } else if (feat.type === 'swatch' || feat.type === 'variant_input') {
        recommendedLiquidCondition = '{% if product.variants.size > 1 %}';
      } else if (feat.type === 'second_image') {
        recommendedLiquidCondition = '{% if product.images.size > 1 %}';
      }

      differentialFeatures.push({
        ...feat,
        isConditional,
        frequency: `${feat.presentIn.length}/${n}`,
        recommendedLiquidCondition
      });
    }

    siblingMatrices.push({
      containerSelector,
      itemSignature,
      totalSiblings: n,
      features: differentialFeatures
    });
  }

  // 7. THIẾT LẬP NÂNG CAO CÓ NGỮ CẢNH DOMAIN
  const advancedSettings = {
    rangeSettings: [],
    selectSettings: [],
    checkboxSettings: []
  };

  if (sectionScope === 'COLLECTION' || sectionScope === 'GENERIC_SECTION') {
    for (const group of repeatingGroups) {
      const cClass = (group.containerEl.className || '');
      const desktopColMatch = cClass.match(/--([2-6])(\s|$|[^a-z0-9\-])/);
      if (desktopColMatch) {
        advancedSettings.rangeSettings.push({
          id: 'columns_desktop',
          type: 'range',
          label: 'Desktop columns (Số cột kéo)',
          min: 2,
          max: 6,
          step: 1,
          default: parseInt(desktopColMatch[1], 10),
          detectedFromClass: desktopColMatch[0].trim(),
          liquidUsage: `popular-products__wrapper--{{ section.settings.columns_desktop }}`
        });
      }
      const mobileColMatch = cClass.match(/--([1-2])-mobile/);
      if (mobileColMatch) {
        advancedSettings.rangeSettings.push({
          id: 'columns_mobile',
          type: 'select',
          label: 'Mobile columns (Số cột mobile)',
          options: ['1', '2'],
          default: mobileColMatch[1],
          detectedFromClass: mobileColMatch[0].trim(),
          liquidUsage: `popular-products--{{ section.settings.columns_mobile }}-mobile`
        });
      }

      advancedSettings.rangeSettings.push({
        id: 'products_to_show',
        type: 'range',
        label: 'Products to show (Số sản phẩm hiển thị)',
        min: 2,
        max: 16,
        step: 1,
        default: group.count,
        liquidUsage: `limit: section.settings.products_to_show`
      });
    }
  }

  const paddingEl = root.querySelector('[class*="-padding"]');
  if (paddingEl) {
    advancedSettings.rangeSettings.push(
      { id: 'padding_top', type: 'range', label: 'Padding Top (Khoảng đệm trên)', min: 0, max: 100, step: 4, unit: 'px', default: 36 },
      { id: 'padding_bottom', type: 'range', label: 'Padding Bottom (Khoảng đệm dưới)', min: 0, max: 100, step: 4, unit: 'px', default: 36 }
    );
  }

  // 8. AUDIT DOMAIN COMPLIANCE
  const domainAudit = auditDomainCompliance(sectionScope, root, parsedSchema, fileContent);

  return {
    sectionScope,
    rawStats: {
      totalLines: fileContent.split('\n').length,
      rawChars: fileContent.length,
      textSlotsCount: textSlots.length,
      imageSlotsCount: imageSlots.length,
      linkSlotsCount: linkSlots.length,
      loopContainersCount: repeatingGroups.length
    },
    detectedColorScheme,
    advancedSettings,
    domainAudit,
    zones,
    textSlots,
    imageSlots,
    linkSlots,
    siblingMatrices
  };
}

// ============================================================================
// 6. PRETTY PRINT REPORT
// ============================================================================
export function printProfileReport(report, filePath) {
  const { reset, bold, dim, red, green, yellow, blue, cyan, magenta } = colors;

  console.log(`\n${bold}${blue}========================================================================${reset}`);
  console.log(`${bold}${cyan}🔍 BÁO CÁO PHÂN VÙNG BIẾN & MA TRẬN NGỮ NGHĨA (SEMANTIC X-RAY PROFILER)${reset}`);
  console.log(`${dim}Tệp phân tích:    ${bold}${filePath}${reset}`);
  console.log(`Phân loại Section: ${bold}${magenta}${report.sectionScope}${reset} (${report.domainAudit.sectionName})`);
  console.log(`${bold}${blue}========================================================================${reset}\n`);

  // 1. Color Scheme của Section
  console.log(`${bold}1. COLOR SCHEME SECTION (1 CLASS CSS):${reset}`);
  if (report.detectedColorScheme) {
    console.log(`   - Class hiện tại: ${bold}${green}${report.detectedColorScheme.className}${reset}`);
    console.log(`   - Thẻ áp dụng:    ${dim}${report.detectedColorScheme.elementPath}${reset}`);
    console.log(`   - Đề xuất Liquid: ${cyan}${report.detectedColorScheme.suggestedSetting}${reset}`);
  } else {
    console.log(`   ${dim}(Section không dùng class color-background-* hoặc color-scheme-* mặc định)${reset}`);
  }

  // 2. Thống kê 3 thuộc tính cần khoanh vùng
  console.log(`\n${bold}2. TỔNG HỢP 3 THUỘC TÍNH ĐẶT BIẾN:${reset}`);
  console.log(`   [1/3] ${bold}${green}TEXT CONTENT:${reset}   ${bold}${report.rawStats.textSlotsCount}${reset} vị trí (tiêu đề, phụ đề, mô tả, nút, badge, giá)`);
  console.log(`   [2/3] ${bold}${yellow}IMAGE SRC:${reset}      ${bold}${report.rawStats.imageSlotsCount}${reset} vị trí (ảnh đại diện, banner, avatar, ảnh hover)`);
  console.log(`   [3/3] ${bold}${cyan}LINK HREF:${reset}      ${bold}${report.rawStats.linkSlotsCount}${reset} vị trí (đường dẫn nút bấm, liên kết sản phẩm/bài viết/API)`);
  console.log(`   ---`);
  console.log(`   Vòng lặp (Loops):    ${bold}${magenta}${report.rawStats.loopContainersCount}${reset} container lặp lại`);

  // 3. MA TRẬN PHÁN ĐOÁN NGỮ NGHĨA (SEMANTIC INFERENCE MATRIX)
  console.log(`\n${bold}3. MA TRẬN PHÁN ĐOÁN NGỮ NGHĨA & HỢP ĐỒNG API (SEMANTIC INFERENCE MATRIX):${reset}`);
  
  // Thu thập các slot có đề xuất đặc thù nghiệp vụ
  const semanticSlots = [...report.textSlots, ...report.linkSlots, ...report.imageSlots]
    .filter(s => s.classification && s.classification.scope !== 'setting' && s.classification.scope !== 'unknown');

  if (semanticSlots.length > 0) {
    const displayedRoles = new Set();
    semanticSlots.forEach((slot, idx) => {
      const roleKey = `${slot.classification.role}:${slot.classification.suggestedId}`;
      if (displayedRoles.has(roleKey)) return;
      displayedRoles.add(roleKey);

      console.log(`   ${bold}► [${slot.classification.entity || 'Entity'}] ${green}${slot.classification.role}${reset}:`);
      console.log(`       - Thẻ DOM:         ${dim}${slot.domPath || slot.tagName}${reset}`);
      console.log(`       - Object Đề Xuất:  ${bold}${cyan}${slot.classification.liquid || slot.classification.suggestedId}${reset}`);
      if (slot.classification.domainContract) {
        console.log(`       - Hợp đồng Domain: ${yellow}${slot.classification.domainContract}${reset}`);
      }
      if (slot.classification.endpoint) {
        console.log(`       - ${bold}${red}API Endpoint:${reset}    ${bold}${magenta}${slot.classification.endpoint}${reset}`);
      }
    });
  } else {
    console.log(`   ${dim}(Không phát hiện slot domain phức tạp ngoài section settings thông thường)${reset}`);
  }

  // 4. BÁO CÁO TUÂN THỦ DOMAIN SHOPIFY OS 2.0 (DOMAIN KNOWLEDGE BLUEPRINT & COMPLIANCE)
  console.log(`\n${bold}4. BÁO CÁO TUÂN THỦ DOMAIN SHOPIFY OS 2.0 (DOMAIN KNOWLEDGE BLUEPRINT):${reset}`);
  console.log(`   Tiêu chuẩn áp dụng cho: ${bold}${cyan}${report.domainAudit.sectionName}${reset}`);
  
  report.domainAudit.features.forEach((feat, idx) => {
    if (feat.isPresent) {
      console.log(`   ${green}✔ [ĐÃ CÓ]${reset} ${bold}${feat.label}${reset} (${feat.id})`);
      if (feat.presentReason) console.log(`       ↳ ${dim}${feat.presentReason}${reset}`);
    } else {
      console.log(`   ${red}✘ [BẮT BUỘC BỔ SUNG]${reset} ${bold}${feat.label}${reset} (${feat.id}):`);
      console.log(`       ↳ Lý do: ${yellow}${feat.description}${reset}`);
    }
  });

  if (report.domainAudit.recommendedSchemaAdditions.length > 0) {
    console.log(`\n   ${bold}${yellow}⚠ GỢI Ý ĐOẠN MÃ SCHEMA CẦN CHÈN VÀO FILE:{reset}`);
    console.log(`   ${dim}Paste vào mảng "settings" trong {% schema %}:${reset}`);
    const snippet = JSON.stringify(report.domainAudit.recommendedSchemaAdditions, null, 4)
      .split('\n')
      .map(line => '   ' + line)
      .join('\n');
    console.log(`${cyan}${snippet}${reset}`);
  }

  // 5. Vòng lặp & Ma trận Biến thể Anh Em
  console.log(`\n${bold}5. PHẠM VI TRONG VÒNG LẶP & MA TRẬN BIẾN THỂ ANH EM (LOOP & SIBLING DIFFERENTIAL):${reset}`);
  if (report.siblingMatrices.length === 0) {
    console.log(`   ${dim}(Section này là tĩnh, không có component lặp lại)${reset}`);
  } else {
    report.siblingMatrices.forEach((matrix, mIdx) => {
      console.log(`\n   ${bold}${magenta}► Container [${mIdx + 1}]:${reset} ${bold}${matrix.containerSelector}${reset}`);
      console.log(`     - Số lượng item anh em: ${bold}${matrix.totalSiblings}${reset} items (Signature: ${cyan}${matrix.itemSignature}${reset})`);

      const conditionals = matrix.features.filter(f => f.isConditional);
      const uniforms = matrix.features.filter(f => !f.isConditional);

      if (conditionals.length > 0) {
        console.log(`     ${yellow}⚠ MA TRẬN BIẾN THỂ: ${conditionals.length} features CHỈ CÓ Ở MỘT SỐ ITEM (Bắt buộc giữ bằng If/Else):${reset}`);
        conditionals.forEach((feat, fIdx) => {
          console.log(`       [${fIdx + 1}] ${bold}${red}${feat.key}${reset}`);
          console.log(`           - Tần suất: ${bold}${feat.frequency}${reset} (Có ở Item: [${feat.presentIn.join(', ')}] | Vắng mặt ở Item: [${feat.absentIn.join(', ')}])`);
          console.log(`           - Đoạn mẫu: ${dim}${feat.sampleText || feat.sampleSnippet.slice(0, 70)}...${reset}`);
          console.log(`           - ${bold}${green}Cú pháp Đề xuất:${reset} ${bold}${cyan}${feat.recommendedLiquidCondition || '{% if ... %}'}${reset}`);
        });
      }

      if (uniforms.length > 0) {
        console.log(`     ${dim}Features đồng nhất 100% (${uniforms.length} features): ${uniforms.map(u => u.key.split(':')[0]).join(', ')}${reset}`);
      }
    });
  }

  // 6. Kế hoạch Chuẩn Hóa An Toàn
  console.log(`\n${bold}6. KỶ LUẬT THI CÔNG DÀNH CHO CODER AI (ANTI-FORGET PROTOCOL):${reset}`);
  console.log(`   ${green}✔${reset} 1. ĐỐI CHIẾU DOMAIN BLUEPRINT: Kiểm tra và bổ sung đầy đủ các setting bắt buộc (Sticky, Menu, Logo, Endpoints).`);
  console.log(`   ${green}✔${reset} 2. SỬ DỤNG ĐÚNG LIQUID CONTRACTS: Menu phải là linklists, giỏ hàng phải đủ 4 endpoint, không hardcode.`);
  console.log(`   ${green}✔${reset} 3. SIBLING COMPOSITE UNION: Giữ nguyên 100% các nhánh If/Else của các biến thể anh em.`);
  console.log(`   ${green}✔${reset} 4. ZERO FAKE RESOURCE FALLBACK: Domain resources (products/collections/articles) dung Empty State 1 dong; linklist/navigation & fallback URL chi dung routes.* chac chan ton tai (/, /collections, /collections/all).`);
  console.log(`\n${bold}${blue}========================================================================${reset}\n`);
}

// ============================================================================
// 7. CLI RUNNER
// ============================================================================
if (process.argv[1] && process.argv[1].endsWith('profile_section_slots.mjs')) {
  const targetFile = process.argv[2];
  if (!targetFile) {
    console.error('Cách dùng: node scripts/profile_section_slots.mjs <đường_dẫn_file_liquid_hoặc_html>');
    process.exit(1);
  }

  if (!fs.existsSync(targetFile)) {
    console.error(`Không tìm thấy file: ${targetFile}`);
    process.exit(1);
  }

  const content = fs.readFileSync(targetFile, 'utf8');
  const report = profileSection(content, { filePath: targetFile });

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printProfileReport(report, targetFile);
  }
}
