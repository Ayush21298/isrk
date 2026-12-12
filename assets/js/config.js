---
layout: null
sitemap: false
---
// Generated from _config.yml. Both values are public by design.
window.ISRK_CONFIG = {
  apiUrl: {{ site.supabase_url | jsonify }},
  apiKey: {{ site.supabase_key | jsonify }},
  env: {{ site.portal_env | jsonify }},
  base: {{ site.baseurl | jsonify }},
  build: "{{ site.time | date: '%s' }}",
  support: {{ site.support | jsonify }},
  supporter: {{ site.supporter | jsonify }}
};
