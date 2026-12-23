function r = sw_xparams(q)
    // Runs the block's own "set" code and records the questions it asks.
    d = fromJSON(q.json, "file");
    base = [];
    if d.block.ref > 0 then base = xcosDiagramToScilab(d.block.base); end
    o = sw_xmake(d.block, base);
    r = struct("title", "", "labels", list(), "values", list(), "custom", %t);
    if typeof(o) <> "Block" then return; end
    global sw__cap
    sw__cap = [];
    funcprot(0);
    function varargout = scicos_getvalue(varargin)
        global sw__cap
        sw__cap = list(varargin(1), varargin(2), varargin(4));
        error("SW_CAPTURED");
    endfunction
    getvalue = scicos_getvalue;
    %scicos_context = struct();
    [%scicos_context, ierr] = script2var(d.context(:), %scicos_context);
    global %scicos_prob
    %scicos_prob = %f;
    execstr("[x, y, typ] = " + o.gui + "(""set"", o);", "errcatch");
    if sw__cap <> [] then
        v = sw__cap(3);
        same = %f;
        if type(o.graphics.exprs) == 10 & type(v) == 10 then
            same = size(v, "*") == size(o.graphics.exprs, "*");
        end
        r.title = strcat(sw__cap(1)(:)', " "); r.labels = list(sw__cap(2)(:)');
        if type(v) == 10 then r.values = list(v(:)'); end
        r.custom = ~same;
    end
    clearglobal sw__cap
endfunction
