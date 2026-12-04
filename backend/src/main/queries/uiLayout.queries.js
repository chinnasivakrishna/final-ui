const { pool } = require('../../resources/connection');

const uiLayoutQueries = {
  /**
   * Resolve page route ID by slug or ID
   */
  async getPageRouteId(slugOrId) {
    if (!slugOrId || slugOrId === 'home' || slugOrId === 'index') {
      return 23;
    }
    if (slugOrId === 'about' || slugOrId === 'about-us') {
      return 24;
    }
    if (slugOrId === 'blogs' || slugOrId === 'blogs-page') {
      return 25;
    }
    if (slugOrId === 'awards' || slugOrId === 'awards-and-achievements' || slugOrId === 'awards-achievements') {
      return 36;
    }
    if (slugOrId === 'events' || slugOrId === 'exhibitions-and-events' || slugOrId === 'exhibitions-events') {
      return 37;
    }
    if (slugOrId === 'videos' || slugOrId === 'videos-page') {
      try {
        const [vRows] = await pool.query(
          `SELECT DISTINCT c.page_route_id FROM tb_ui_components c WHERE c.component_key = 'featured-videos' AND c.status = 'active' LIMIT 1`
        );
        if (vRows.length > 0 && vRows[0].page_route_id) {
          return Number(vRows[0].page_route_id);
        }
      } catch {}
      return 39;
    }
    if (!isNaN(Number(slugOrId))) {
      return Number(slugOrId);
    }
    try {
      const [rows] = await pool.query(
        `SELECT id FROM tb_config_routes WHERE route = ? OR route = ? OR LOWER(page) LIKE ? LIMIT 1`,
        [`/${slugOrId}`, slugOrId, `%${slugOrId}%`]
      );
      if (rows.length > 0) {
        return rows[0].id;
      }
    } catch {
      // If tb_config_routes is not present in web_schema, use standard fallback
    }
    return 23;
  },

  /**
   * Retrieve published component configurations for a page (Public Web UI)
   */
  async getPublishedPageConfig(orgCode, pageRouteId) {
    const cleanOrg = orgCode || 'taiton';
    const [rows] = await pool.query(
      `SELECT 
         c.id as component_id,
         c.component_key,
         c.label as component_label,
         t.id as template_id,
         t.template_key as layout_id,
         t.label as layout_label,
         cnt.content_json,
         cnt.content_version,
         cnt.synced_at as updated_at
       FROM tb_ui_components c
       JOIN tb_ui_page_components pc 
         ON c.id = pc.component_id
        AND (LOWER(pc.org_code) = LOWER(?) OR (LOWER(?) IN ('tait', 'taiton', 'org_taiton') AND LOWER(pc.org_code) IN ('tait', 'taiton', 'org_taiton')))
        AND pc.status != 'inactive'
       JOIN tb_ui_component_content cnt 
         ON cnt.page_component_id = pc.id AND cnt.status = 'live'
       JOIN tb_ui_templates t 
         ON cnt.template_id = t.id
       WHERE c.page_route_id = ? AND c.status = 'active'
       ORDER BY CASE WHEN LOWER(pc.org_code) = LOWER(?) THEN 0 ELSE 1 END, pc.sort_order ASC, c.id ASC, cnt.id DESC`,
      [cleanOrg, cleanOrg, Number(pageRouteId), cleanOrg]
    );
    return rows;
  },
};

module.exports = uiLayoutQueries;

