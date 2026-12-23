function r = sw_xopen(q)
    scs_m = xcosDiagramToScilab(q.path);
    r = struct("base", q.path, "title", strcat(scs_m.props.title(1)), "context", list(scs_m.props.context(:)'), ..
               "tf", scs_m.props.tf, "tol", list(scs_m.props.tol(:)'), "blocks", list(), "links", list(), "skipped", list());
    for i = 1:length(scs_m.objs)
        o = scs_m.objs(i);
        select typeof(o)
        case "Block" then
            r.blocks($ + 1) = sw_xblock(o, i);
        case "Text" then
            t = o.graphics;
            r.blocks($ + 1) = struct("ref", i, "name", "TEXT", "x", t.orig(1), "y", t.orig(2), "w", t.sz(1), "h", t.sz(2), "text", strcat(t.exprs(1)), "note", %t);
        case "Link" then
            r.links($ + 1) = struct("ref", i, "from", list(o.from), "to", list(o.to), "xx", list(o.xx(:)'), "yy", list(o.yy(:)'), "ct", list(o.ct));
        case "Deleted" then
        else
            r.skipped($ + 1) = typeof(o);
        end
    end
endfunction
