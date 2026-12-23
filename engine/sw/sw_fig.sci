function r = sw_fig(q)
    // Reads the engine's own figure. Anything that cannot be redrawn faithfully sets exact = %f,
    // and the app then shows the engine's image instead.
    f = sw_handle(q.fid);
    r = struct("id", q.fid, "exact", %t, "why", "", "background", f.background, "size", f.axes_size, ..
               "colormap", list(f.color_map), "axes", list());
    n = 0;
    for i = size(f.children, "*"):-1:1
        c = f.children(i);
        if c.type <> "Axes" then
            r.exact = %f; r.why = c.type;
            return
        end
        if c.visible == "off" then continue; end
        a = struct("bounds", c.axes_bounds, "margins", c.margins, "view", c.view, "angles", c.rotation_angles, ..
                   "data_bounds", c.data_bounds, "zoom", c.zoom_box, "tight", c.tight_limits, "log", c.log_flags, ..
                   "reverse", c.axes_reverse, "box", c.box, "visible", c.axes_visible, "cube", c.cube_scaling, "hidden", c.hidden_axis_color, "iso", c.isoview, ..
                   "grid", c.grid, "xloc", c.x_location, "yloc", c.y_location, "background", c.background, ..
                   "foreground", c.foreground, "font_size", c.font_size, "colormap", list(c.color_map), ..
                   "title", sw_label(c.title), "xlabel", sw_label(c.x_label), "ylabel", sw_label(c.y_label), "zlabel", sw_label(c.z_label), ..
                   "xt", list(c.x_ticks.locations'), "xl", list(c.x_ticks.labels'), "yt", list(c.y_ticks.locations'), "yl", list(c.y_ticks.labels'), ..
                   "zt", list(c.z_ticks.locations'), "zl", list(c.z_ticks.labels'), "items", list(), "legend", list());
        [items, legend_, ok, why, n] = sw_items(c, n);
        a.items = items; a.legend = legend_;
        if ~ok then
            r.exact = %f; r.why = why;
            return
        end
        r.axes($ + 1) = a;
    end
endfunction
