function scs_m = sw_xbuild(path)
    d = fromJSON(path, "file");
    if d.base <> "" then
        base = xcosDiagramToScilab(d.base);
        scs_m = base; scs_m.objs = list();
    else
        base = [];
        scs_m = scicos_diagram();
    end
    scs_m.props.title = d.title;
    scs_m.props.context = d.context(:);
    if d.context == [] then scs_m.props.context = ""; end
    scs_m.props.tf = d.tf;
    scs_m.props.tol = matrix(d.tol, size(scs_m.props.tol));
    nb = sw_count(d.blocks);
    for i = 1:nb
        b = d.blocks(i);
        o = sw_xmake(b, base);
        if b.changed then o = sw_xeval(o, scs_m.props.context); end
        if typeof(o) == "Block" then
            o.graphics.pin = zeros(o.graphics.pin); o.graphics.pout = zeros(o.graphics.pout);
            o.graphics.pein = zeros(o.graphics.pein); o.graphics.peout = zeros(o.graphics.peout);
        end
        scs_m.objs(i) = o;
    end
    nl = sw_count(d.links);
    for i = 1:nl
        l = d.links(i); k = nb + i;
        if l.ref > 0 then
            o = base.objs(l.ref);
        else
            o = scicos_link();
        end
        o.xx = l.xx(:); o.yy = l.yy(:); o.ct = l.ct(:)'; o.from = l.from(:)'; o.to = l.to(:)';
        scs_m.objs(k) = o;
        ends = list(o.from, o.to);
        for j = 1:2
            e = ends(j);
            if o.ct(2) == -1 then
                if e(3) == 0 then scs_m.objs(e(1)).graphics.peout(e(2)) = k; else scs_m.objs(e(1)).graphics.pein(e(2)) = k; end
            else
                if e(3) == 0 then scs_m.objs(e(1)).graphics.pout(e(2)) = k; else scs_m.objs(e(1)).graphics.pin(e(2)) = k; end
            end
        end
    end
endfunction
