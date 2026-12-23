function [items, leg, ok, why, n] = sw_items(parent, n)
    items = list(); leg = list(); ok = %t; why = "";
    k = parent.children;
    for i = size(k, "*"):-1:1
        h = k(i);
        if h.type <> "Legend" & h.visible == "off" then continue; end
        select h.type
        case "Compound" then
            [it, l2, ok, why, n] = sw_items(h, n);
            for j = 1:length(it), items($ + 1) = it(j); end
            for j = 1:length(l2), leg($ + 1) = l2(j); end
            if ~ok then return; end
        case "Polyline" then
            n = n + size(h.data, 1);
            if h.polyline_style <> 1 | h.fill_mode == "on" | h.bar_width <> 0 & h.polyline_style <> 1 | h.interp_color_mode == "on" | h.mark_size_unit == "tabulated" & %f then
                ok = %f; why = "Polyline style"; return
            end
            if size(h.mark_foreground, "*") > 1 | size(h.mark_background, "*") > 1 | size(h.mark_size, "*") > 1 then
                ok = %f; why = "Marks with several colours or sizes"; return
            end
            d = h.data;
            if size(d, 2) < 3 then d(:, 3) = 0; end
            items($ + 1) = struct("kind", "line", "uid", msprintf("%d", h.uid), "x", list(d(:, 1)'), "y", list(d(:, 2)'), "z", list(d(:, 3)'), ..
                "line", h.line_mode, "color", h.foreground, "style", h.line_style, "width", h.thickness, "closed", h.closed, ..
                "mark", h.mark_mode, "mark_style", h.mark_style, "mark_size", h.mark_size, "mark_unit", h.mark_size_unit, ..
                "mark_fg", h.mark_foreground, "mark_bg", h.mark_background);
        case "Plot3d" then
            d = h.data; n = n + size(d.z, "*");
            if h.color_flag > 1 then
                ok = %f; why = "Shaded surface"; return
            end
            items($ + 1) = struct("kind", "surf", "x", list(d.x(:)'), "y", list(d.y(:)'), "z", list(d.z(:)'), ..
                "flag", h.color_flag, "mode", h.color_mode, "edge", h.foreground, "hidden", h.hiddencolor, "width", h.thickness);
        case "Legend" then
            leg($ + 1) = struct("text", list(h.text), "where", h.legend_location, "links", list(sw_uids(h.links)));
        else
            ok = %f; why = h.type; return
        end
        if n > 200000 then
            ok = %f; why = "More than 200,000 points"; return
        end
    end
endfunction
